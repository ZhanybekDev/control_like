import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { ChatFilesService } from './chat-files.service';
import { UPLOAD_DRAFT_TTL_SECONDS } from './upload-expectations.service';
import { ChatUploadService } from './chat-upload.service';
import {
  ChatAttachment,
  UPLOADS_PREFIX,
} from './entities/chat-attachment.entity';

// Сутки — с запасом на черновик, брошенный вечером и отправленный утром.
const ABANDONED_AFTER_MS = UPLOAD_DRAFT_TTL_SECONDS * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Почасовая уборка хранилища чата. Место на диске ограничено, и то, чего
 * больше никто не увидит, не должно на нём лежать.
 *
 * 1. Брошенные черновики: файл прикрепили и не отправили.
 * 2. Загрузки, у которых удалены все сообщения.
 * 3. Черновые объекты, оставшиеся после сбоя посреди обработки.
 * 4. Готовые файлы, на которые не ссылается ни одна загрузка.
 *
 * Шаги независимы: сбой одного пишется в лог и не мешает остальным.
 */
@Injectable()
export class ChatUploadSweeper {
  private readonly logger = new Logger(ChatUploadSweeper.name);

  constructor(
    private readonly uploads: ChatUploadService,
    private readonly files: ChatFilesService,
    private readonly storage: StorageService,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async sweep(): Promise<void> {
    await this.step('брошенных черновиков', () => this.abandonedDrafts());
    await this.step('загрузок удалённых сообщений', () =>
      this.uploads.dropOrphans(),
    );
    await this.step('черновых объектов', () => this.staleUploadObjects());
    await this.step('файлов без ссылок', () => this.files.collectGarbage());
  }

  private async step(what: string, run: () => Promise<number>): Promise<void> {
    try {
      const removed = await run();
      if (removed > 0) this.logger.log(`Удалено ${what}: ${removed}`);
    } catch (error) {
      this.logger.error(
        `Уборка ${what} сорвалась`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async abandonedDrafts(): Promise<number> {
    const abandoned = await this.attachments.find({
      where: {
        boundAt: IsNull(),
        createdAt: LessThan(new Date(Date.now() - ABANDONED_AFTER_MS)),
      },
    });
    let removed = 0;
    for (const attachment of abandoned) {
      try {
        await this.uploads.discard(attachment);
        removed += 1;
      } catch (error) {
        this.logger.error(
          `Брошенное вложение ${attachment.id} не удалено`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return removed;
  }

  /**
   * Черновой объект обычно удаляет сама обработка. Остаётся он, только если
   * процесс упал между сохранением файла и удалением черновика. Объект,
   * который ещё обрабатывается, не трогается.
   */
  private async staleUploadObjects(): Promise<number> {
    const threshold = Date.now() - ABANDONED_AFTER_MS;
    const stale = new Map<string, string>();
    for await (const object of this.storage.list(UPLOADS_PREFIX)) {
      if (object.lastModified.getTime() > threshold) continue;
      stale.set(object.key.slice(UPLOADS_PREFIX.length), object.key);
    }
    if (stale.size === 0) return 0;

    const ids = [...stale.keys()].filter((id) => UUID.test(id));
    const busy = ids.length
      ? await this.attachments.find({
          select: { id: true },
          where: { id: In(ids), status: 'processing' },
        })
      : [];
    for (const attachment of busy) stale.delete(attachment.id);
    await this.storage.deleteMany([...stale.values()]);
    return stale.size;
  }
}
