import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { Repository } from 'typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import { StorageService } from '../storage/storage.service';
import { toAttachmentView } from './chat-views.service';
import type { AttachmentEvent } from './dto/chat.views';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { MediaError, probe, run } from './media/ffmpeg';
import { WorkQueue } from './media/work-queue';

const THUMB_EDGE = 480;
const THUMB_QUALITY = 80;
const POSTER_WIDTH = 720;
const POSTER_AT_SECONDS = 0.5;
const VIDEO_MAX_EDGE = 1920;
const VIDEO_AUDIO_BITRATE = '128k';
const FAILURE_REASON_CHARS = 300;

const POSTER_TIMEOUT_MS = 60_000;
// 200 МБ видео на одном ядре с preset veryfast — единицы минут; полчаса —
// это уже зависание, а не долгий файл.
const VIDEO_TIMEOUT_MS = 30 * 60_000;

// Форматы, которые браузер покажет сам. Остальное (TIFF, BMP, HEIF…)
// пересохраняется в JPEG — иначе в просмотрщике вместо фото была бы пустота.
const BROWSER_IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif']);

/**
 * Обработка загруженных фото и видео.
 *
 * Фото — превью 480px. Видео — постер и перекодирование в H.264/AAC с
 * `+faststart`: исходник с телефона (HEVC, webm) Safari и Telegram WebView не
 * сыграют, а без faststart видео не начнётся, пока не скачается целиком.
 * Уже совместимое видео только перепаковывается — без потери качества и за
 * секунды.
 *
 * Две очереди: лёгкая (фото) не ждёт, пока перекодируется чьё-то
 * длинное видео.
 */
@Injectable()
export class MediaProcessingService implements OnModuleInit {
  private readonly logger = new Logger(MediaProcessingService.name);
  private readonly light = new WorkQueue(2);
  private readonly heavy = new WorkQueue(1);
  private readonly queued = new Set<string>();

  constructor(
    private readonly storage: StorageService,
    private readonly realtime: RealtimeService,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(ChatRoom)
    private readonly rooms: Repository<ChatRoom>,
  ) {}

  /** Обработка, прерванная рестартом, продолжается — иначе файл завис бы навсегда. */
  async onModuleInit(): Promise<void> {
    const unfinished = await this.attachments.find({
      select: { id: true, kind: true },
      where: { status: 'processing' },
    });
    for (const attachment of unfinished) this.enqueue(attachment);
    if (unfinished.length > 0) {
      this.logger.log(`Возобновлена обработка файлов: ${unfinished.length}`);
    }
  }

  enqueue(attachment: Pick<ChatAttachment, 'id' | 'kind'>): void {
    if (this.queued.has(attachment.id)) return;
    this.queued.add(attachment.id);
    const queue = attachment.kind === 'video' ? this.heavy : this.light;
    queue.push(async () => {
      try {
        await this.process(attachment.id);
      } finally {
        this.queued.delete(attachment.id);
      }
    });
  }

  private async process(id: string): Promise<void> {
    const attachment = await this.attachments.findOne({ where: { id } });
    if (!attachment || attachment.status !== 'processing') return;

    const dir = await mkdtemp(join(tmpdir(), 'nod-chat-'));
    const input = join(dir, 'input');
    try {
      await this.storage.downloadTo(attachment.objectKey, input);
      if (attachment.kind === 'image') await this.image(attachment, input);
      else if (attachment.kind === 'video')
        await this.video(attachment, input, dir);
      attachment.status = 'ready';
      attachment.failureReason = null;
    } catch (error) {
      const reason =
        error instanceof MediaError
          ? error.message
          : 'Файл не удалось обработать';
      this.logger.warn(
        `Вложение ${id} (${attachment.kind}) не обработано: ${error instanceof Error ? error.message : String(error)}`,
      );
      attachment.status = 'failed';
      attachment.failureReason = reason.slice(0, FAILURE_REASON_CHARS);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    // Только поля самого файла. Пока шла обработка, вложение могли отправить —
    // `save` целиком вернул бы `messageId` и `position` из снимка до отправки и
    // отвязал файл от сообщения.
    await this.attachments.update(
      { id },
      {
        status: attachment.status,
        failureReason: attachment.failureReason,
        objectKey: attachment.objectKey,
        thumbKey: attachment.thumbKey,
        posterKey: attachment.posterKey,
        mime: attachment.mime,
        size: attachment.size,
        originalName: attachment.originalName,
        width: attachment.width,
        height: attachment.height,
        durationMs: attachment.durationMs,
      },
    );
    await this.announce(
      await this.attachments.findOneOrFail({ where: { id } }),
    );
  }

  private async image(
    attachment: ChatAttachment,
    input: string,
  ): Promise<void> {
    let metadata: sharp.Metadata;
    try {
      metadata = await sharp(input).metadata();
    } catch {
      throw new MediaError('Это не изображение или файл повреждён');
    }
    if (!metadata.width || !metadata.height || !metadata.format) {
      throw new MediaError('Не удалось прочитать размеры изображения');
    }
    // EXIF-поворот: кадр с телефона хранится боком и поворачивается при показе.
    const rotated = (metadata.orientation ?? 1) >= 5;
    attachment.width = rotated ? metadata.height : metadata.width;
    attachment.height = rotated ? metadata.width : metadata.height;

    if (!BROWSER_IMAGE_FORMATS.has(metadata.format)) {
      const jpeg = await sharp(input).rotate().jpeg({ quality: 90 }).toBuffer();
      const key = siblingKey(attachment.objectKey, 'display.jpg');
      await this.storage.putBuffer(key, jpeg, 'image/jpeg');
      await this.storage.deleteMany([attachment.objectKey]);
      attachment.objectKey = key;
      attachment.mime = 'image/jpeg';
      attachment.size = jpeg.length;
    } else {
      attachment.mime = `image/${metadata.format}`;
    }

    const thumb = await sharp(input, { animated: false })
      .rotate()
      .resize({
        width: THUMB_EDGE,
        height: THUMB_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: THUMB_QUALITY })
      .toBuffer();
    const thumbKey = siblingKey(attachment.objectKey, 'thumb.webp');
    await this.storage.putBuffer(thumbKey, thumb, 'image/webp');
    attachment.thumbKey = thumbKey;
  }

  private async video(
    attachment: ChatAttachment,
    input: string,
    dir: string,
  ): Promise<void> {
    const source = await probe(input).catch(() => {
      throw new MediaError('Это не видео или файл повреждён');
    });
    if (!source.video) throw new MediaError('В файле нет видеодорожки');

    const poster = join(dir, 'poster.jpg');
    const seekTo =
      source.durationMs !== null
        ? Math.min(POSTER_AT_SECONDS, source.durationMs / 2000)
        : 0;
    await run(
      'ffmpeg',
      [
        '-y',
        '-ss',
        String(seekTo),
        '-i',
        input,
        '-frames:v',
        '1',
        '-vf',
        `scale='min(${POSTER_WIDTH},iw)':-2`,
        '-q:v',
        '3',
        poster,
      ],
      POSTER_TIMEOUT_MS,
    );
    const posterKey = siblingKey(attachment.objectKey, 'poster.jpg');
    await this.storage.putFile(posterKey, poster, 'image/jpeg');
    attachment.posterKey = posterKey;

    const output = join(dir, 'video.mp4');
    const compatible =
      source.video.codec === 'h264' &&
      (source.audioCodec === null || source.audioCodec === 'aac') &&
      /mp4|mov/.test(source.formatName);
    const args = compatible
      ? ['-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy']
      : [
          '-y',
          '-i',
          input,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p',
          '-vf',
          `scale='min(${VIDEO_MAX_EDGE},iw)':'min(${VIDEO_MAX_EDGE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
          '-c:a',
          'aac',
          '-b:a',
          VIDEO_AUDIO_BITRATE,
        ];
    await run(
      'ffmpeg',
      [...args, '-movflags', '+faststart', output],
      VIDEO_TIMEOUT_MS,
    );

    const result = await probe(output);
    await this.replaceOriginal(attachment, output, 'video.mp4', 'video/mp4');
    attachment.width = result.video?.width ?? source.video.width;
    attachment.height = result.video?.height ?? source.video.height;
    attachment.durationMs = result.durationMs ?? source.durationMs;
  }

  private async replaceOriginal(
    attachment: ChatAttachment,
    path: string,
    name: string,
    mime: string,
  ): Promise<void> {
    const key = siblingKey(attachment.objectKey, name);
    await this.storage.putFile(key, path, mime);
    if (key !== attachment.objectKey) {
      await this.storage.deleteMany([attachment.objectKey]);
    }
    attachment.objectKey = key;
    attachment.mime = mime;
    attachment.size = (await stat(path)).size;
    // Скачанный файл должен называться тем, чем он стал: «clip.webm» с MP4
    // внутри плеер на телефоне не откроет.
    attachment.originalName = withExtension(
      attachment.originalName,
      name.slice(name.lastIndexOf('.')),
    );
  }

  /**
   * Готово — или не вышло. Загрузившему — всегда (его черновик ждёт файл);
   * треду — если сообщение уже отправлено и файл в нём крутит спиннер.
   */
  private async announce(attachment: ChatAttachment): Promise<void> {
    const room = await this.roomOf(attachment);
    const event: AttachmentEvent = {
      attachment: toAttachmentView(attachment),
      messageId: attachment.messageId,
      room: room && {
        id: room.id,
        cabinetLowId: room.cabinetLowId,
        cabinetHighId: room.cabinetHighId,
      },
    };
    if (room) {
      this.realtime.toCabinets(
        [room.cabinetLowId, room.cabinetHighId],
        ServerEvent.AttachmentUpdated,
        event,
      );
    } else {
      this.realtime.toUser(
        attachment.uploaderId,
        ServerEvent.AttachmentUpdated,
        event,
      );
    }
  }

  private async roomOf(attachment: ChatAttachment): Promise<ChatRoom | null> {
    if (attachment.messageId === null) return null;
    const message = await this.messages.findOne({
      where: { id: attachment.messageId },
    });
    return message
      ? this.rooms.findOne({ where: { id: message.roomId } })
      : null;
  }
}

export function withExtension(fileName: string, extension: string): string {
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return `${base}${extension}`;
}

/** Производный файл кладётся рядом с оригиналом: `chat/…/<id>/thumb.webp`. */
export function siblingKey(objectKey: string, name: string): string {
  return `${objectKey.slice(0, objectKey.lastIndexOf('/') + 1)}${name}`;
}
