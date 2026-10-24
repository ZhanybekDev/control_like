import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { AttachmentProcessingService } from './attachment-processing.service';
import { ChatAccessService } from './chat-access.service';
import { ChatConfig } from './chat.config';
import { downloadName } from './chat-files.service';
import { ChatFile } from './entities/chat-file.entity';
import {
  UploadExpectationsService,
  type UploadExpectation,
} from './upload-expectations.service';
import { toAttachmentView } from './chat-views.service';
import type { AttachmentView } from './dto/chat.views';
import type {
  StartUploadDto,
  UploadAs,
  StartUploadResult,
} from './dto/upload.inputs';
import {
  ChatAttachment,
  uploadKeyOf,
  type AttachmentKind,
} from './entities/chat-attachment.entity';

/** ACL входит в поиск: знание хеша само по себе не даёт доступ к файлу. */
export const REUSABLE_UPLOAD_SQL = `
  SELECT f.id FROM "chat_attachment" a
    JOIN "chat_file" f ON f.id = a."fileId"
   WHERE a.kind = $1 AND a."sourceSha256" = $2 AND a.size = $3
     AND a.status = 'ready' AND a."fileId" IS NOT NULL
     AND (
       (a."boundAt" IS NULL AND a."uploaderId" = $4)
       OR (a."boundAt" IS NOT NULL AND EXISTS (
         SELECT 1 FROM "chat_message_attachment" l
           JOIN "chat_message" m ON m.id = l."messageId"
           JOIN "chat_room" r ON r.id = m."roomId"
          WHERE l."attachmentId" = a.id AND m."deletedAt" IS NULL
            AND $5 IN (r."cabinetLowId", r."cabinetHighId")
       ))
     )
   LIMIT 1 FOR UPDATE OF f`;

const BYTES_IN_MB = 1024 * 1024;

/**
 * Во что превращается файл по тому, как его отправляют.
 *
 * SVG картинкой не бывает: это документ со скриптами, и показанный с нашего
 * origin он исполнился бы от имени сотрудника. Такой файл уходит файлом.
 */
export function attachmentKindFor(as: UploadAs, mime: string): AttachmentKind {
  const type = mime.toLowerCase();
  if (as === 'file') return 'file';
  if (type.startsWith('image/') && !type.startsWith('image/svg'))
    return 'image';
  if (type.startsWith('video/')) return 'video';
  throw new UnsupportedMediaTypeException(
    'Это не фото и не видео — отправьте его как файл',
  );
}

/**
 * Загрузка файлов частями.
 *
 * Cloudflare режет тело запроса на ~100 МБ, а файл бывает до 200. Поэтому
 * клиент шлёт его кусками по `CHAT_UPLOAD_PART_MB`, бэкенд перекладывает
 * каждый кусок в S3 multipart, а в конце S3 склеивает их в черновой объект
 * сам — файл не проходит через память сервера целиком. Из черновика
 * обработка делает хранимый файл (`AttachmentProcessingService`).
 */
@Injectable()
export class ChatUploadService {
  private readonly logger = new Logger(ChatUploadService.name);
  constructor(
    private readonly access: ChatAccessService,
    private readonly config: ChatConfig,
    private readonly storage: StorageService,
    private readonly processing: AttachmentProcessingService,
    private readonly expectations: UploadExpectationsService,
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
  ) {}

  async start(userId: number, dto: StartUploadDto): Promise<StartUploadResult> {
    const actor = await this.access.seated(userId);
    if (dto.size > this.config.maxFileBytes) {
      throw new PayloadTooLargeException(
        `Файл больше ${this.config.maxFileBytes / BYTES_IN_MB} МБ`,
      );
    }
    const kind = attachmentKindFor(dto.as, dto.mime);
    const id = dto.uploadId ?? randomUUID();
    let multipart: string | null = null;
    let outcome: 'attached' | 'need_upload' | null = null;
    let result: StartUploadResult;
    try {
      result = await this.db.transaction<StartUploadResult>(async (manager) => {
        // Блокировка работает и до INSERT; два повтора одного запроса не создают
        // два multipart. Первичный ключ дополнительно защищает разные процессы.
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          ['chat-upload', id],
        );
        const previous = await manager.findOne(ChatAttachment, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (previous) {
          previous.file =
            previous.fileId === null
              ? null
              : await manager.findOneByOrFail(ChatFile, {
                  id: previous.fileId,
                });
          if (
            previous.uploaderId !== userId ||
            previous.kind !== kind ||
            previous.size !== dto.size ||
            previous.mime !== dto.mime ||
            previous.originalName !==
              (previous.file
                ? downloadName(dto.name, previous.file)
                : dto.name) ||
            previous.status === 'failed' ||
            previous.boundAt !== null
          ) {
            throw new ConflictException('Этот id загрузки уже использован');
          }
          if (previous.status === 'uploading') {
            const expected = await this.expectations.require(userId, id);
            if (expected.sha256 !== (dto.sourceSha256 ?? null)) {
              throw new ConflictException('Этот id загрузки уже использован');
            }
          } else if (
            dto.sourceSha256 &&
            previous.sourceSha256 !== dto.sourceSha256
          ) {
            throw new ConflictException('Этот id загрузки уже использован');
          }
          if (previous.status !== 'uploading') {
            return {
              status: 'attached',
              attachment: toAttachmentView(previous),
            };
          }
          return {
            id,
            partSize: previous.partSize,
            partCount: previous.partCount,
            ...(dto.sourceSha256 ? { status: 'need_upload' as const } : {}),
          };
        }
        const partSize = this.config.partBytes;
        const partCount = Math.max(1, Math.ceil(dto.size / partSize));
        const row = manager.create(ChatAttachment, {
          id,
          uploaderId: userId,
          kind,
          mime: dto.mime,
          size: dto.size,
          originalName: dto.name,
          partSize,
          partCount,
          sourceSha256: null,
          fileId: null,
          failureReason: null,
          boundAt: null,
          s3UploadId: null,
          status: 'uploading',
        });
        if (dto.sourceSha256) {
          const [match] = await manager.query<{ id: string }[]>(
            REUSABLE_UPLOAD_SQL,
            [kind, dto.sourceSha256, dto.size, userId, actor.cabinetId],
          );
          if (match) {
            // SQL держит блокировку файла до INSERT и COMMIT: GC не удалит
            // найденное содержимое между проверкой прав и созданием ссылки.
            const file = await manager.findOneByOrFail(ChatFile, {
              id: match.id,
            });
            await manager.update(ChatFile, file.id, {
              linkedAt: () => 'now()',
            });
            row.file = file;
            row.fileId = file.id;
            row.status = 'ready';
            row.sourceSha256 = dto.sourceSha256;
            row.originalName = downloadName(dto.name, file);
            await manager.insert(ChatAttachment, row);
            outcome = 'attached';
            return { status: 'attached', attachment: toAttachmentView(row) };
          }
        }
        await this.expectations.remember(userId, id, dto.sourceSha256);
        multipart = await this.storage.createMultipart(
          uploadKeyOf(id),
          dto.mime,
        );
        row.s3UploadId = multipart;
        await manager.insert(ChatAttachment, row);
        if (dto.sourceSha256) outcome = 'need_upload';
        return {
          id,
          partSize,
          partCount,
          ...(dto.sourceSha256 ? { status: 'need_upload' as const } : {}),
        };
      });
    } catch (error) {
      // Ошибка INSERT/COMMIT не должна оставлять незавершённый S3 multipart.
      // При потере ответа COMMIT сначала проверяем, не сохранился ли черновик.
      if (multipart !== null) {
        const committed = await this.attachments.existsBy({ id });
        if (!committed)
          await this.storage.abortMultipart(uploadKeyOf(id), multipart);
      }
      throw error;
    }
    if (outcome !== null) {
      this.logger.log({
        event: 'chat_upload_preflight',
        outcome,
        savedBytes: outcome === 'attached' ? dto.size : 0,
      });
    }
    return result;
  }

  async putPart(
    userId: number,
    id: string,
    partNumber: number,
    body: Buffer,
  ): Promise<void> {
    const attachment = await this.ownUploading(userId, id);
    if (partNumber < 1 || partNumber > attachment.partCount) {
      throw new BadRequestException(
        `Часть ${partNumber} вне диапазона 1…${attachment.partCount}`,
      );
    }
    const expected =
      partNumber < attachment.partCount
        ? attachment.partSize
        : attachment.size - attachment.partSize * (attachment.partCount - 1);
    if (body.length !== expected) {
      throw new BadRequestException(
        `Часть ${partNumber}: пришло ${body.length} байт, ожидалось ${expected}`,
      );
    }
    await this.storage.uploadPart(
      uploadKeyOf(attachment.id),
      attachment.s3UploadId as string,
      partNumber,
      body,
    );
  }

  /**
   * Сверка по S3, а не по памяти процесса: части могли прийти параллельно,
   * в разном порядке и даже в разные процессы. Что S3 принял — то и склеится.
   * Дальше файл любого вида идёт в обработку: фото и видео пережимаются,
   * документ сжимается, и одинаковое сводится к одному хранимому файлу.
   */
  async complete(userId: number, id: string): Promise<AttachmentView> {
    await this.access.seated(userId);
    let expected: UploadExpectation | null = null;
    const result = await this.db.transaction(async (manager) => {
      const attachment = await manager.findOne(ChatAttachment, {
        where: { id, uploaderId: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!attachment) throw new NotFoundException('Загрузка не найдена');
      if (attachment.status !== 'uploading') {
        attachment.file =
          attachment.fileId === null
            ? null
            : await manager.findOneByOrFail(ChatFile, {
                id: attachment.fileId,
              });
        return attachment;
      }
      expected = await this.expectations.require(userId, id);
      const key = uploadKeyOf(id);
      const uploadId = attachment.s3UploadId as string;
      try {
        const parts = await this.storage.listParts(key, uploadId);
        const received = parts.reduce((sum, part) => sum + (part.Size ?? 0), 0);
        if (
          parts.length !== attachment.partCount ||
          received !== attachment.size
        ) {
          throw new BadRequestException(
            `Загружено частей: ${parts.length} из ${attachment.partCount} — повторите недостающие`,
          );
        }
        await this.storage.completeMultipart(
          key,
          uploadId,
          [...parts].sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0)),
        );
      } catch (error) {
        // S3 мог завершить multipart перед падением процесса/COMMIT. Повтор
        // продолжает проверку собранного объекта, а не создаёт новую загрузку.
        if (!(error instanceof Error) || error.name !== 'NoSuchUpload')
          throw error;
      }
      const object = await this.storage.get(key, null);
      const hash = createHash('sha256');
      let received = 0;
      // Сейчас части — сырые байты, Brotli применяется только к хранению.
      // При добавлении транспортного Content-Encoding хешировать нужно ПОСЛЕ
      // распаковки HTTP-тела, до обработки изображения/видео и Brotli.
      for await (const chunk of object.body) {
        const bytes = chunk as Buffer;
        received += bytes.length;
        hash.update(bytes);
      }
      const sourceSha256 = hash.digest('hex');
      if (
        received !== attachment.size ||
        (expected.sha256 !== null && sourceSha256 !== expected.sha256)
      ) {
        await this.storage.deleteMany([key]);
        await manager.delete(ChatAttachment, { id });
        this.logger.warn({ event: 'chat_upload_hash_mismatch', count: 1 });
        return null; // Исключение после COMMIT, иначе DELETE откатится.
      }
      attachment.sourceSha256 = sourceSha256;
      attachment.s3UploadId = null;
      attachment.status = 'processing';
      await manager.update(
        ChatAttachment,
        { id },
        {
          sourceSha256,
          s3UploadId: null,
          status: 'processing',
        },
      );
      return attachment;
    });
    if (expected) await this.expectations.forget(userId, id, expected);
    if (!result)
      throw new BadRequestException('Хеш или размер файла не совпадает');
    if (result.status === 'processing') void this.processing.enqueue(result);
    return toAttachmentView(result);
  }

  /** Человек убрал файл из черновика — он не нужен ни в S3, ни в базе. */
  async cancel(userId: number, id: string): Promise<void> {
    let expected: UploadExpectation | null = null;
    await this.db.transaction(async (manager) => {
      const attachment = await manager.findOne(ChatAttachment, {
        where: { id, uploaderId: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!attachment) throw new NotFoundException('Загрузка не найдена');
      if (attachment.boundAt !== null) {
        throw new ConflictException('Файл уже отправлен — удалите сообщение');
      }
      expected = await this.expectations.forCleanup(userId, id);
      const key = uploadKeyOf(id);
      if (attachment.s3UploadId)
        await this.storage.abortMultipart(key, attachment.s3UploadId);
      await this.storage.deleteMany([key]);
      await manager.delete(ChatAttachment, { id });
    });
    if (expected) await this.expectations.forget(userId, id, expected);
  }

  /**
   * Неотправленная загрузка вместе с черновым объектом — для отмены и для
   * уборки брошенных. Готовый файл, на который она ссылалась, остаётся:
   * на него могут ссылаться другие, а без ссылок его уберёт уборка файлов.
   */
  async discard(attachment: ChatAttachment): Promise<void> {
    const expected = await this.expectations.forCleanup(
      attachment.uploaderId,
      attachment.id,
    );
    const key = uploadKeyOf(attachment.id);
    if (attachment.s3UploadId) {
      await this.storage.abortMultipart(key, attachment.s3UploadId);
    }
    await this.storage.deleteMany([key]);
    await this.attachments.delete({ id: attachment.id });
    if (expected)
      await this.expectations.forget(
        attachment.uploaderId,
        attachment.id,
        expected,
      );
  }

  /**
   * Загрузки, которых не осталось ни в одном сообщении: все сообщения с ними
   * удалены. Их файлы после этого подберёт уборка файлов.
   */
  async dropOrphans(): Promise<number> {
    const result = await this.attachments
      .createQueryBuilder()
      .delete()
      .where('"boundAt" IS NOT NULL')
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM "chat_message_attachment" l WHERE l."attachmentId" = "chat_attachment"."id")',
      )
      .execute();
    return result.affected ?? 0;
  }

  /**
   * Вложение для скачивания, вместе с файлом. Отправленное доступно любому,
   * кто сидит в кабинете треда хотя бы одного живого сообщения с ним, в том
   * числе пересланного. Неотправленное — только загрузившему (превью в
   * черновике). Для постороннего вложение неотличимо от несуществующего.
   */
  async readable(userId: number, id: string): Promise<ChatAttachment> {
    const actor = await this.access.seated(userId);
    const attachment = await this.attachments.findOne({
      where: { id },
      relations: { file: true },
    });
    if (!attachment) throw new NotFoundException('Файл не найден');

    if (attachment.boundAt === null) {
      if (attachment.uploaderId !== actor.userId) {
        throw new NotFoundException('Файл не найден');
      }
      return attachment;
    }
    const [row] = await this.db.query<{ visible: boolean }[]>(
      `SELECT EXISTS (
         SELECT 1 FROM "chat_message_attachment" l
           JOIN "chat_message" m ON m.id = l."messageId"
           JOIN "chat_room" r ON r.id = m."roomId"
          WHERE l."attachmentId" = $1
            AND m."deletedAt" IS NULL
            AND $2 IN (r."cabinetLowId", r."cabinetHighId")
       ) AS visible`,
      [id, actor.cabinetId],
    );
    if (!row.visible) throw new NotFoundException('Файл не найден');
    return attachment;
  }

  async readableObserved(
    userId: number,
    roomId: number,
    id: string,
  ): Promise<ChatAttachment> {
    await this.access.observedRoom(userId, roomId);
    const attachment = await this.attachments
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.file', 'file')
      .where('a.id = :id', { id })
      .andWhere(
        `EXISTS (SELECT 1 FROM chat_message_attachment l
        JOIN chat_message m ON m.id = l."messageId"
        WHERE l."attachmentId" = a.id AND m."roomId" = :roomId AND m."deletedAt" IS NULL)`,
        { roomId },
      )
      .getOne();
    if (!attachment) throw new NotFoundException('Файл не найден');
    return attachment;
  }

  private async ownUploading(
    userId: number,
    id: string,
  ): Promise<ChatAttachment> {
    const attachment = await this.attachments.findOne({
      where: { id, uploaderId: userId },
    });
    if (!attachment) throw new NotFoundException('Загрузка не найдена');
    if (attachment.status !== 'uploading' || attachment.s3UploadId === null) {
      throw new ConflictException('Загрузка уже завершена');
    }
    return attachment;
  }
}
