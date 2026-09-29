import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { AttachmentProcessingService } from './attachment-processing.service';
import { ChatAccessService } from './chat-access.service';
import { ChatConfig } from './chat.config';
import { toAttachmentView } from './chat-views.service';
import type { AttachmentView } from './dto/chat.views';
import type {
  StartUploadDto,
  UploadAs,
  UploadTicket,
} from './dto/upload.inputs';
import {
  ChatAttachment,
  uploadKeyOf,
  type AttachmentKind,
} from './entities/chat-attachment.entity';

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
  constructor(
    private readonly access: ChatAccessService,
    private readonly config: ChatConfig,
    private readonly storage: StorageService,
    private readonly processing: AttachmentProcessingService,
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
  ) {}

  async start(userId: number, dto: StartUploadDto): Promise<UploadTicket> {
    const actor = await this.access.seated(userId);
    if (dto.size > this.config.maxFileBytes) {
      throw new PayloadTooLargeException(
        `Файл больше ${this.config.maxFileBytes / BYTES_IN_MB} МБ`,
      );
    }
    const kind = attachmentKindFor(dto.as, dto.mime);
    const partSize = this.config.partBytes;
    const partCount = Math.max(1, Math.ceil(dto.size / partSize));

    const id = randomUUID();
    const s3UploadId = await this.storage.createMultipart(
      uploadKeyOf(id),
      dto.mime,
    );
    await this.attachments.insert({
      id,
      uploaderId: actor.userId,
      kind,
      status: 'uploading',
      s3UploadId,
      mime: dto.mime,
      size: dto.size,
      originalName: dto.name,
      partSize,
      partCount,
    });
    return { id, partSize, partCount };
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
    const attachment = await this.ownUploading(userId, id);
    const key = uploadKeyOf(attachment.id);
    const uploadId = attachment.s3UploadId as string;
    const parts = await this.storage.listParts(key, uploadId);
    const received = parts.reduce((sum, part) => sum + (part.Size ?? 0), 0);
    if (parts.length !== attachment.partCount || received !== attachment.size) {
      throw new BadRequestException(
        `Загружено частей: ${parts.length} из ${attachment.partCount} — повторите недостающие`,
      );
    }
    await this.storage.completeMultipart(
      key,
      uploadId,
      [...parts].sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0)),
    );

    const result = await this.attachments.update(
      { id: attachment.id, status: 'uploading' },
      { s3UploadId: null, status: 'processing' },
    );
    if (result.affected !== 1) {
      throw new ConflictException('Загрузка уже завершена');
    }
    attachment.s3UploadId = null;
    attachment.status = 'processing';
    void this.processing.enqueue(attachment);
    return toAttachmentView(attachment);
  }

  /** Человек убрал файл из черновика — он не нужен ни в S3, ни в базе. */
  async cancel(userId: number, id: string): Promise<void> {
    const attachment = await this.attachments.findOne({
      where: { id, uploaderId: userId },
    });
    if (!attachment) throw new NotFoundException('Загрузка не найдена');
    if (attachment.boundAt !== null) {
      throw new ConflictException('Файл уже отправлен — удалите сообщение');
    }
    await this.discard(attachment);
  }

  /**
   * Неотправленная загрузка вместе с черновым объектом — для отмены и для
   * уборки брошенных. Готовый файл, на который она ссылалась, остаётся:
   * на него могут ссылаться другие, а без ссылок его уберёт уборка файлов.
   */
  async discard(attachment: ChatAttachment): Promise<void> {
    const key = uploadKeyOf(attachment.id);
    if (attachment.s3UploadId) {
      await this.storage.abortMultipart(key, attachment.s3UploadId);
    }
    await this.storage.deleteMany([key]);
    await this.attachments.delete({ id: attachment.id });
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
