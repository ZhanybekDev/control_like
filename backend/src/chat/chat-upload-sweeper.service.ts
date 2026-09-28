import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Repository } from 'typeorm';
import { ChatUploadService } from './chat-upload.service';
import { ChatAttachment } from './entities/chat-attachment.entity';

// Сутки — с запасом на черновик, брошенный вечером и отправленный утром.
const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Уборка брошенных загрузок: файл прикрепили и не отправили (закрыли
 * вкладку, передумали). Без уборки такие файлы копились бы в хранилище
 * вечно — их не видит никто, кроме диска.
 */
@Injectable()
export class ChatUploadSweeper {
  private readonly logger = new Logger(ChatUploadSweeper.name);

  constructor(
    private readonly uploads: ChatUploadService,
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async sweep(): Promise<void> {
    const abandoned = await this.attachments.find({
      where: {
        messageId: IsNull(),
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
    if (removed > 0) {
      this.logger.log(`Удалено брошенных вложений: ${removed}`);
    }
  }
}
