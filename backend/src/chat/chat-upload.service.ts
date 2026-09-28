import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { ChatAccessService, isMember } from './chat-access.service';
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
  type AttachmentKind,
} from './entities/chat-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { MediaProcessingService } from './media-processing.service';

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
 * Cloudflare режет тело запроса на ~100 МБ, а файл бывает до 200: поэтому
 * клиент шлёт его кусками по `CHAT_UPLOAD_PART_MB`, бэкенд перекладывает
 * каждый кусок в S3 multipart, а в конце S3 склеивает их сам. Файл не
 * проходит через диск и память сервера целиком.
 */
@Injectable()
export class ChatUploadService {
  constructor(
    private readonly access: ChatAccessService,
    private readonly config: ChatConfig,
    private readonly storage: StorageService,
    private readonly processing: MediaProcessingService,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(ChatRoom)
    private readonly rooms: Repository<ChatRoom>,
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
    const now = new Date();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const objectKey = `chat/${now.getUTCFullYear()}/${month}/${id}/original`;
    const s3UploadId = await this.storage.createMultipart(objectKey, dto.mime);

    await this.attachments.insert({
      id,
      uploaderId: actor.userId,
      kind,
      status: 'uploading',
      objectKey,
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
      attachment.objectKey,
      attachment.s3UploadId as string,
      partNumber,
      body,
    );
  }

  /**
   * Сверка по S3, а не по памяти процесса: части могли прийти параллельно,
   * в разном порядке и даже в разные процессы. Что S3 принял — то и склеится.
   */
  async complete(userId: number, id: string): Promise<AttachmentView> {
    const attachment = await this.ownUploading(userId, id);
    const uploadId = attachment.s3UploadId as string;
    const parts = await this.storage.listParts(attachment.objectKey, uploadId);
    const received = parts.reduce((sum, part) => sum + (part.Size ?? 0), 0);
    if (parts.length !== attachment.partCount || received !== attachment.size) {
      throw new BadRequestException(
        `Загружено частей: ${parts.length} из ${attachment.partCount} — повторите недостающие`,
      );
    }
    await this.storage.completeMultipart(
      attachment.objectKey,
      uploadId,
      [...parts].sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0)),
    );

    attachment.s3UploadId = null;
    attachment.status = attachment.kind === 'file' ? 'ready' : 'processing';
    await this.attachments.save(attachment);
    if (attachment.status === 'processing') {
      this.processing.enqueue(attachment);
    }
    return toAttachmentView(attachment);
  }

  /** Человек убрал файл из черновика — он не нужен ни в S3, ни в базе. */
  async cancel(userId: number, id: string): Promise<void> {
    const attachment = await this.attachments.findOne({
      where: { id, uploaderId: userId },
    });
    if (!attachment) throw new NotFoundException('Загрузка не найдена');
    if (attachment.messageId !== null) {
      throw new ConflictException('Файл уже отправлен — удалите сообщение');
    }
    await this.discard(attachment);
  }

  /** Вложение и все его объекты — для отмены и для уборки брошенных. */
  async discard(attachment: ChatAttachment): Promise<void> {
    if (attachment.s3UploadId) {
      await this.storage.abortMultipart(
        attachment.objectKey,
        attachment.s3UploadId,
      );
    }
    await this.storage.deleteMany(
      [attachment.objectKey, attachment.thumbKey, attachment.posterKey].filter(
        (key): key is string => key !== null,
      ),
    );
    await this.attachments.delete({ id: attachment.id });
  }

  /**
   * Файл для скачивания. Отправленный — любому, кто сидит в кабинетах его
   * треда; ещё не отправленный — только загрузившему (превью в черновике).
   * Для постороннего вложение неотличимо от несуществующего.
   */
  async readable(userId: number, id: string): Promise<ChatAttachment> {
    const actor = await this.access.seated(userId);
    const attachment = await this.attachments.findOne({ where: { id } });
    if (!attachment) throw new NotFoundException('Файл не найден');

    if (attachment.messageId === null) {
      if (attachment.uploaderId !== actor.userId) {
        throw new NotFoundException('Файл не найден');
      }
      return attachment;
    }
    const message = await this.messages.findOne({
      where: { id: attachment.messageId },
    });
    const room = message
      ? await this.rooms.findOne({ where: { id: message.roomId } })
      : null;
    if (
      !message ||
      message.deletedAt !== null ||
      !room ||
      !isMember(room, actor.cabinetId)
    ) {
      throw new NotFoundException('Файл не найден');
    }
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
