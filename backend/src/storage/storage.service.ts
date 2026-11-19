import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
  UploadPartCommand,
  type Part,
} from '@aws-sdk/client-s3';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, createWriteStream } from 'node:fs';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Предел S3 на одно DeleteObjects.
const DELETE_BATCH = 1000;

export interface StoredObject {
  body: Readable;
  contentLength: number;
  contentRange: string | null;
  etag: string | null;
}

export interface ListedObject {
  key: string;
  lastModified: Date;
}

/**
 * Объектное хранилище файлов (MinIO, S3-протокол).
 *
 * Хранилище приватное и наружу не публикуется: файлы отдаёт бэкенд, проверив,
 * что читатель сидит в кабинете треда. Поэтому никаких presigned-ссылок —
 * ссылка, которая открывается без сессии, пережила бы и увольнение, и
 * пересадку.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: ConfigService) {
    this.bucket = config.getOrThrow<string>('S3_BUCKET');
    this.client = new S3Client({
      endpoint: config.getOrThrow<string>('S3_ENDPOINT'),
      // MinIO регион не проверяет, но SDK без него не подписывает запрос.
      region: config.getOrThrow<string>('S3_REGION'),
      // MinIO адресует бакет путём, а не поддоменом.
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('S3_ACCESS_KEY'),
        secretAccessKey: config.getOrThrow<string>('S3_SECRET_KEY'),
      },
    });
  }

  /** Бакет заводится сам: свежий стенд не должен падать на первой загрузке. */
  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!(error instanceof NotFound) && !isStatus(error, 404)) throw error;
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`Создан бакет «${this.bucket}»`);
    }
  }

  async createMultipart(key: string, contentType: string): Promise<string> {
    const result = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      }),
    );
    if (!result.UploadId) {
      throw new Error(`S3 не выдал UploadId для «${key}»`);
    }
    return result.UploadId;
  }

  async uploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    body: Buffer,
  ): Promise<void> {
    await this.client.send(
      new UploadPartCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
        Body: body,
        ContentLength: body.length,
      }),
    );
  }

  /** Все принятые части загрузки — по ним сверяется, всё ли дошло. */
  async listParts(key: string, uploadId: string): Promise<Part[]> {
    const parts: Part[] = [];
    let marker: string | undefined;
    do {
      const page = await this.client.send(
        new ListPartsCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          PartNumberMarker: marker,
        }),
      );
      parts.push(...(page.Parts ?? []));
      marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
    } while (marker !== undefined);
    return parts;
  }

  async completeMultipart(
    key: string,
    uploadId: string,
    parts: Part[],
  ): Promise<void> {
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts.map((part) => ({
            PartNumber: part.PartNumber,
            ETag: part.ETag,
          })),
        },
      }),
    );
  }

  async abortMultipart(key: string, uploadId: string): Promise<void> {
    try {
      await this.client.send(
        new AbortMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
        }),
      );
    } catch (error) {
      // Загрузки уже нет (собрана или отменена раньше) — цель достигнута.
      if (!isStatus(error, 404)) throw error;
    }
  }

  /** `contentEncoding` — если байты сжаты для отдачи с `Content-Encoding`. */
  async putFile(
    key: string,
    path: string,
    contentType: string,
    options: { contentEncoding?: string } = {},
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: createReadStream(path),
        ContentType: contentType,
        ...(options.contentEncoding
          ? { ContentEncoding: options.contentEncoding }
          : {}),
      }),
    );
  }

  /** Небольшой файл целиком из памяти — без временного файла на диске. */
  async putBuffer(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: body.length,
        ContentType: contentType,
      }),
    );
  }

  /** Скачивает объект во временный файл — ffmpeg и sharp читают с диска. */
  async downloadTo(key: string, path: string): Promise<void> {
    const object = await this.get(key, null);
    await pipeline(object.body, createWriteStream(path));
  }

  /**
   * Поток объекта целиком или диапазоном (`bytes=0-1023`) — видео браузер
   * тянет кусками, перематывая.
   */
  async get(key: string, range: string | null): Promise<StoredObject> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          ...(range ? { Range: range } : {}),
        }),
      );
      if (!result.Body) {
        throw new Error(`S3 вернул пустое тело для «${key}»`);
      }
      return {
        body: result.Body as Readable,
        contentLength: result.ContentLength ?? 0,
        contentRange: result.ContentRange ?? null,
        etag: result.ETag ?? null,
      };
    } catch (error) {
      if (error instanceof NoSuchKey || isStatus(error, 404)) {
        throw new NotFoundException('Файл не найден в хранилище');
      }
      if (isStatus(error, HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)) {
        throw new HttpException(
          'Запрошенный диапазон вне файла',
          HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
        );
      }
      throw error;
    }
  }

  /** Все объекты под префиксом — постранично, сколько бы их ни было. */
  async *list(prefix: string): AsyncGenerator<ListedObject> {
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const object of page.Contents ?? []) {
        if (object.Key && object.LastModified) {
          yield { key: object.Key, lastModified: object.LastModified };
        }
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
  }

  async deleteMany(keys: string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += DELETE_BATCH) {
      const batch = keys.slice(start, start + DELETE_BATCH);
      const result = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      // S3 отвечает 200, даже если часть объектов не удалилась: отказы — в
      // теле ответа, и молча оставить их на диске нельзя.
      const failed = result.Errors ?? [];
      if (failed.length > 0) {
        throw new Error(
          `S3 не удалил ${failed.length} объект(ов): ${failed
            .map((error) => `${error.Key} — ${error.Code}`)
            .join(', ')}`,
        );
      }
    }
  }
}

function isStatus(error: unknown, status: number): boolean {
  return (
    error instanceof S3ServiceException &&
    error.$metadata.httpStatusCode === status
  );
}
