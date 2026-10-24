import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { In, Repository } from 'typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import { ChatObservationPolicy } from './chat-observation.policy';
import { StorageService } from '../storage/storage.service';
import { AttachmentGoneError, ChatFilesService } from './chat-files.service';
import { toAttachmentView } from './chat-views.service';
import type { AttachmentEvent } from './dto/chat.views';
import {
  ChatAttachment,
  uploadKeyOf,
  type AttachmentKind,
} from './entities/chat-attachment.entity';
import { ChatMessageAttachment } from './entities/chat-message-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { IMAGE_MIME, VIDEO_MIME } from './media/formats';
import { sha256Of } from './media/hash';
import { makeImage } from './media/image';
import { MediaError } from './media/media-error';
import { packFile } from './media/pack';
import { makeVideo } from './media/video';
import { WorkQueue } from './media/work-queue';

const FAILURE_REASON_CHARS = 300;

/**
 * Превращает присланный файл в хранимый.
 *
 * - Фото пережимается в WebP до 2560px без метаданных (`makeImage`).
 * - Видео приводится к H.264/AAC 1080p (`makeVideo`).
 * - Документ сжимается Brotli, если это заметно (`packFile`).
 *
 * Одинаковое хранится один раз. Тот же исходник второй раз не
 * обрабатывается: берётся готовый файл прошлой загрузки. Одинаковый
 * результат из разных исходников (то же фото с другими метаданными)
 * сходится в один файл по хэшу итоговых байтов.
 *
 * Очередь на каждый вид: фото готово за секунды, видео и сжатие большого
 * документа — за минуты, и фото не должны стоять за чужим фильмом.
 */
@Injectable()
export class AttachmentProcessingService implements OnModuleInit {
  private readonly logger = new Logger(AttachmentProcessingService.name);
  private readonly queues: Record<AttachmentKind, WorkQueue> = {
    image: new WorkQueue(2),
    video: new WorkQueue(1),
    file: new WorkQueue(1),
  };
  private readonly queued = new Map<string, Promise<void>>();

  constructor(
    private readonly storage: StorageService,
    private readonly files: ChatFilesService,
    private readonly realtime: RealtimeService,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
    @InjectRepository(ChatMessageAttachment)
    private readonly links: Repository<ChatMessageAttachment>,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(ChatRoom)
    private readonly rooms: Repository<ChatRoom>,
    private readonly observation: ChatObservationPolicy,
  ) {}

  /** Обработка, прерванная рестартом, продолжается — иначе файл завис бы навсегда. */
  async onModuleInit(): Promise<void> {
    const unfinished = await this.attachments.find({
      select: { id: true, kind: true },
      where: { status: 'processing' },
    });
    for (const attachment of unfinished) void this.enqueue(attachment);
    if (unfinished.length > 0) {
      this.logger.log(`Возобновлена обработка файлов: ${unfinished.length}`);
    }
  }

  /**
   * В очередь своего вида. Обещание исполняется, когда обработка закончена
   * (удачно или нет — итог записан в загрузку), и никогда не отклоняется:
   * ждать его можно, а ловить нечего.
   */
  enqueue(attachment: Pick<ChatAttachment, 'id' | 'kind'>): Promise<void> {
    const queued = this.queued.get(attachment.id);
    if (queued) return queued;
    const done = new Promise<void>((resolve) => {
      this.queues[attachment.kind].push(async () => {
        try {
          await this.process(attachment.id);
        } catch (error) {
          // Очередь ошибок не ловит: всё, что не стало причиной «не удалось
          // обработать», — сбой базы или хранилища, и его место в логе.
          this.logger.error(
            `Обработка вложения ${attachment.id} сорвалась`,
            error instanceof Error ? error.stack : String(error),
          );
        } finally {
          this.queued.delete(attachment.id);
          resolve();
        }
      });
    });
    this.queued.set(attachment.id, done);
    return done;
  }

  private async process(id: string): Promise<void> {
    const attachment = await this.attachments.findOne({ where: { id } });
    const pending = attachment?.status === 'processing';
    if (attachment && pending) await this.prepare(attachment);
    // Черновик больше не нужен: загрузка готова, не удалась или удалена,
    // пока ждала очереди.
    if (!attachment || pending) await this.dropUpload(id);
    if (pending) await this.announce(id);
  }

  private async prepare(attachment: ChatAttachment): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), 'nod-chat-'));
    try {
      await this.store(attachment, dir);
    } catch (error) {
      if (error instanceof AttachmentGoneError) {
        this.logger.log(error.message);
        return;
      }
      await this.fail(attachment, error);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private async store(attachment: ChatAttachment, dir: string): Promise<void> {
    const input = join(dir, 'upload');
    await this.storage.downloadTo(uploadKeyOf(attachment.id), input);
    const sourceSha256 = await sha256Of(input);
    await this.attachments.update({ id: attachment.id }, { sourceSha256 });

    switch (attachment.kind) {
      case 'file':
        return this.storeDocument(attachment, input, sourceSha256, dir);
      case 'image':
        return this.storeImage(attachment, input, sourceSha256, dir);
      case 'video':
        return this.storeVideo(attachment, input, sourceSha256, dir);
    }
  }

  /** Документ хранится байт в байт, так что его содержимое и есть исходник. */
  private async storeDocument(
    attachment: ChatAttachment,
    input: string,
    sha256: string,
    dir: string,
  ): Promise<void> {
    if (await this.files.linkExisting(attachment, 'file', sha256)) return;
    const packed = await packFile(input, join(dir, 'packed'));
    await this.files.linkNew(attachment, {
      kind: 'file',
      sha256,
      mime: attachment.mime,
      size: packed.size,
      width: null,
      height: null,
      durationMs: null,
      content: {
        path: packed.path,
        encoding: packed.encoding,
        storedSize: packed.storedSize,
      },
      thumbPath: null,
      posterPath: null,
    });
  }

  private async storeImage(
    attachment: ChatAttachment,
    input: string,
    sourceSha256: string,
    dir: string,
  ): Promise<void> {
    if (await this.files.linkSameSource(attachment, sourceSha256)) return;
    const image = await makeImage(input, dir);
    const sha256 = await sha256Of(image.path);
    if (await this.files.linkExisting(attachment, 'image', sha256)) return;
    const size = (await stat(image.path)).size;
    await this.files.linkNew(attachment, {
      kind: 'image',
      sha256,
      mime: IMAGE_MIME,
      size,
      width: image.width,
      height: image.height,
      durationMs: null,
      content: { path: image.path, encoding: null, storedSize: size },
      thumbPath: image.thumbPath,
      posterPath: null,
    });
  }

  private async storeVideo(
    attachment: ChatAttachment,
    input: string,
    sourceSha256: string,
    dir: string,
  ): Promise<void> {
    if (await this.files.linkSameSource(attachment, sourceSha256)) return;
    const video = await makeVideo(input, dir);
    const sha256 = await sha256Of(video.path);
    if (await this.files.linkExisting(attachment, 'video', sha256)) return;
    const size = (await stat(video.path)).size;
    await this.files.linkNew(attachment, {
      kind: 'video',
      sha256,
      mime: VIDEO_MIME,
      size,
      width: video.width,
      height: video.height,
      durationMs: video.durationMs,
      content: { path: video.path, encoding: null, storedSize: size },
      thumbPath: null,
      posterPath: video.posterPath,
    });
  }

  /**
   * Причина видна человеку у файла. Понятная (не то содержимое, нет
   * видеодорожки) — как есть. Остальное — общей фразой, а подробности
   * остаются в логе.
   */
  private async fail(
    attachment: ChatAttachment,
    error: unknown,
  ): Promise<void> {
    const reason =
      error instanceof MediaError
        ? error.message
        : 'Файл не удалось обработать';
    if (error instanceof MediaError) {
      const cause = error.cause instanceof Error ? error.cause.message : null;
      this.logger.warn(
        `Вложение ${attachment.id} (${attachment.kind}) не обработано: ${error.message}${cause ? ` — ${cause}` : ''}`,
      );
    } else {
      this.logger.error(
        `Вложение ${attachment.id} (${attachment.kind}) не обработано`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    await this.attachments.update(
      { id: attachment.id, status: 'processing' },
      {
        status: 'failed',
        failureReason: reason.slice(0, FAILURE_REASON_CHARS),
      },
    );
  }

  private async dropUpload(id: string): Promise<void> {
    try {
      await this.storage.deleteMany([uploadKeyOf(id)]);
    } catch (error) {
      this.logger.error(
        `Черновой объект загрузки ${id} не удалён, его уберёт почасовая уборка`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Готово или не вышло. Если загрузка ещё черновик, событие получает
   * загрузивший: его черновик ждёт файл. Если она уже отправлена — треды её
   * сообщений, где файл крутит спиннер.
   */
  private async announce(id: string): Promise<void> {
    const attachment = await this.attachments.findOne({
      where: { id },
      relations: { file: true },
    });
    if (!attachment) return;
    const view = toAttachmentView(attachment);

    const links = await this.links.find({ where: { attachmentId: id } });
    if (links.length === 0) {
      this.realtime.toUser(
        attachment.uploaderId,
        ServerEvent.AttachmentUpdated,
        {
          attachment: view,
          messageId: null,
          room: null,
        } satisfies AttachmentEvent,
      );
      return;
    }

    const messages = await this.messages.find({
      where: { id: In(links.map((link) => link.messageId)) },
    });
    const rooms = await this.rooms.find({
      where: { id: In([...new Set(messages.map((m) => m.roomId))]) },
    });
    const roomsById = new Map(rooms.map((room) => [room.id, room]));
    for (const message of messages) {
      const room = roomsById.get(message.roomId);
      if (!room) {
        throw new Error(
          `Тред #${message.roomId} сообщения #${message.id} не найден`,
        );
      }
      await this.observation.changed(room.id);
      this.realtime.toCabinets(
        [room.cabinetLowId, room.cabinetHighId],
        ServerEvent.AttachmentUpdated,
        {
          attachment: view,
          messageId: message.id,
          room: {
            id: room.id,
            cabinetLowId: room.cabinetLowId,
            cabinetHighId: room.cabinetHighId,
          },
        } satisfies AttachmentEvent,
      );
    }
  }
}
