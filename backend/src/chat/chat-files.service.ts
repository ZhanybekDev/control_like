import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import {
  DataSource,
  type EntityManager,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { StorageService } from '../storage/storage.service';
import {
  ChatAttachment,
  ORIGINAL_NAME_MAX_CHARS,
  type AttachmentKind,
} from './entities/chat-attachment.entity';
import { ChatFile, type StoredEncoding } from './entities/chat-file.entity';
import {
  IMAGE_EXTENSION,
  IMAGE_MIME,
  VIDEO_EXTENSION,
  VIDEO_MIME,
} from './media/formats';

const FILES_PREFIX = 'chat/files/';

// Файл без ссылок живёт ещё час. Обработка, которая только что его нашла,
// отмечает `linkedAt` и ссылается одной транзакцией, но уборка должна видеть
// такой файл свежим и не трогать его.
const UNLINKED_GRACE = '1 hour';
const GARBAGE_BATCH = 500;

const EXTENSION_BY_MIME: Record<string, string> = {
  [IMAGE_MIME]: IMAGE_EXTENSION,
  [VIDEO_MIME]: VIDEO_EXTENSION,
};

/** Загрузку удалили, пока шла обработка: привязывать файл не к чему. */
export class AttachmentGoneError extends Error {}

export interface NewFile {
  kind: AttachmentKind;
  sha256: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  content: {
    path: string;
    encoding: StoredEncoding | null;
    storedSize: number;
  };
  thumbPath: string | null;
  posterPath: string | null;
}

type LinkedFile = Pick<ChatFile, 'id' | 'kind' | 'mime'>;

/**
 * Имя, под которым файл скачивается. Документ сохраняет своё имя. Фото и
 * видео получают расширение того, чем они стали: «clip.mov» с MP4 внутри
 * плеер на телефоне не откроет.
 */
export function downloadName(
  originalName: string,
  file: Pick<ChatFile, 'kind' | 'mime'>,
): string {
  if (file.kind === 'file') return originalName;
  const extension = EXTENSION_BY_MIME[file.mime];
  if (!extension) {
    throw new Error(`Для ${file.mime} не задано расширение файла`);
  }
  return withExtension(originalName, extension);
}

export function withExtension(fileName: string, extension: string): string {
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  // Имя с новым расширением не должно вылезти за длину колонки.
  const room = ORIGINAL_NAME_MAX_CHARS - [...extension].length;
  return `${[...base].slice(0, room).join('')}${extension}`;
}

/**
 * Хранилище готовых файлов, по одному на содержимое.
 *
 * Загрузка ссылается на готовый файл: на свой новый или на такой же, уже
 * сохранённый раньше. Ссылка ставится одной транзакцией с отметкой
 * `linkedAt`, а уборка удаляет только давно не привязанные файлы без ссылок.
 * Поэтому уборка и привязка не разминутся: либо привязка увидит, что файла
 * уже нет, и сохранит свой, либо уборка увидит свежую отметку и файл оставит.
 */
@Injectable()
export class ChatFilesService {
  private readonly logger = new Logger(ChatFilesService.name);

  constructor(
    private readonly storage: StorageService,
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(ChatFile)
    private readonly files: Repository<ChatFile>,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
  ) {}

  /**
   * Такой файл уже хранится: загрузка ссылается на него и ничего не
   * сохраняет. false — такого файла нет, в том числе если его только что
   * убрала уборка.
   */
  linkExisting(
    attachment: ChatAttachment,
    kind: AttachmentKind,
    sha256: string,
  ): Promise<boolean> {
    return this.db.transaction(async (manager) => {
      const file = await this.touch(manager, kind, sha256);
      if (!file) return false;
      await this.link(manager, attachment, file);
      return true;
    });
  }

  /**
   * Тот же исходник уже присылали: берётся его готовый файл, обработка не
   * повторяется. Для видео это минуты перекодирования.
   */
  async linkSameSource(
    attachment: ChatAttachment,
    sourceSha256: string,
  ): Promise<boolean> {
    const twin = await this.attachments.findOne({
      where: {
        kind: attachment.kind,
        sourceSha256,
        fileId: Not(IsNull()),
        id: Not(attachment.id),
      },
      relations: { file: true },
    });
    if (!twin?.file) return false;
    return this.linkExisting(attachment, twin.file.kind, twin.file.sha256);
  }

  /**
   * Новый файл. Объекты кладутся под собственный id файла, а строка и ссылка
   * пишутся одной транзакцией. Если такое же содержимое параллельно сохранила
   * другая обработка, остаётся её файл, а свои объекты удаляются.
   */
  async linkNew(attachment: ChatAttachment, draft: NewFile): Promise<void> {
    const id = randomUUID();
    const prefix = `${FILES_PREFIX}${id}/`;
    const keys = {
      objectKey: `${prefix}content`,
      thumbKey: draft.thumbPath === null ? null : `${prefix}thumb.webp`,
      posterKey: draft.posterPath === null ? null : `${prefix}poster.jpg`,
    };
    const written = [keys.objectKey, keys.thumbKey, keys.posterKey].filter(
      (key): key is string => key !== null,
    );

    let kept: LinkedFile;
    try {
      await this.storage.putFile(
        keys.objectKey,
        draft.content.path,
        draft.mime,
        draft.content.encoding === null
          ? {}
          : { contentEncoding: draft.content.encoding },
      );
      if (draft.thumbPath !== null && keys.thumbKey !== null) {
        await this.storage.putFile(
          keys.thumbKey,
          draft.thumbPath,
          'image/webp',
        );
      }
      if (draft.posterPath !== null && keys.posterKey !== null) {
        await this.storage.putFile(
          keys.posterKey,
          draft.posterPath,
          'image/jpeg',
        );
      }
      kept = await this.db.transaction(async (manager) => {
        const file = await this.insertOrTouch(manager, {
          id,
          ...keys,
          kind: draft.kind,
          sha256: draft.sha256,
          mime: draft.mime,
          size: draft.size,
          storedSize: draft.content.storedSize,
          encoding: draft.content.encoding,
          width: draft.width,
          height: draft.height,
          durationMs: draft.durationMs,
        });
        await this.link(manager, attachment, file);
        return file;
      });
    } catch (error) {
      await this.deleteObjects(written, `несохранённого файла ${id}`);
      throw error;
    }
    if (kept.id !== id) {
      await this.deleteObjects(written, `дубля файла ${kept.id}`);
    }
  }

  /**
   * Файлы, на которые не ссылается ни одна загрузка, — из базы и хранилища.
   * Условия повторяются в самом DELETE: между выборкой и удалением на файл
   * могла сослаться новая загрузка.
   */
  async collectGarbage(): Promise<number> {
    const candidates = await this.files
      .createQueryBuilder('f')
      .where('f.linkedAt < now() - CAST(:grace AS interval)', {
        grace: UNLINKED_GRACE,
      })
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM "chat_attachment" a WHERE a."fileId" = f.id)',
      )
      .orderBy('f.linkedAt', 'ASC')
      .take(GARBAGE_BATCH)
      .getMany();

    let removed = 0;
    for (const file of candidates) {
      const result = await this.files
        .createQueryBuilder()
        .delete()
        .where('id = :id', { id: file.id })
        .andWhere('"linkedAt" < now() - CAST(:grace AS interval)', {
          grace: UNLINKED_GRACE,
        })
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM "chat_attachment" a WHERE a."fileId" = "chat_file"."id")',
        )
        .execute();
      if (result.affected !== 1) continue;
      const deleted = await this.deleteObjects(
        [file.objectKey, file.thumbKey, file.posterKey].filter(
          (key): key is string => key !== null,
        ),
        `файла ${file.id} без ссылок`,
      );
      if (deleted) removed += 1;
    }
    return removed;
  }

  private async touch(
    manager: EntityManager,
    kind: AttachmentKind,
    sha256: string,
  ): Promise<LinkedFile | null> {
    const result = await manager
      .createQueryBuilder()
      .update(ChatFile)
      .set({ linkedAt: () => 'now()' })
      .where('kind = :kind AND sha256 = :sha256', { kind, sha256 })
      .returning(['id', 'kind', 'mime'])
      .execute();
    const rows = result.raw as LinkedFile[];
    return rows[0] ?? null;
  }

  private async insertOrTouch(
    manager: EntityManager,
    row: Omit<ChatFile, 'linkedAt' | 'createdAt'>,
  ): Promise<LinkedFile> {
    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(ChatFile)
      .values({ ...row, linkedAt: () => 'now()' })
      .orUpdate(['linkedAt'], ['kind', 'sha256'])
      .returning(['id', 'kind', 'mime'])
      .execute();
    const [file] = result.raw as LinkedFile[];
    return file;
  }

  /**
   * Готовой становится только загрузка, которая всё ещё ждёт обработки:
   * удалённую или уже готовую повторная обработка не тронет.
   */
  private async link(
    manager: EntityManager,
    attachment: ChatAttachment,
    file: LinkedFile,
  ): Promise<void> {
    const result = await manager.update(
      ChatAttachment,
      { id: attachment.id, status: 'processing' },
      {
        fileId: file.id,
        status: 'ready',
        failureReason: null,
        originalName: downloadName(attachment.originalName, file),
      },
    );
    if (result.affected !== 1) {
      throw new AttachmentGoneError(
        `Загрузка ${attachment.id} удалена до конца обработки`,
      );
    }
  }

  /**
   * Строка уже удалена или привязка уже прошла, поэтому сбой удаления
   * объектов не отменяет сделанного. Он оставляет лишние байты, и об этом
   * пишется в лог с ключами.
   */
  private async deleteObjects(keys: string[], what: string): Promise<boolean> {
    try {
      await this.storage.deleteMany(keys);
      return true;
    } catch (error) {
      this.logger.error(
        `Объекты ${what} не удалены из хранилища: ${keys.join(', ')}`,
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }
}
