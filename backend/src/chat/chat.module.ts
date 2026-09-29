import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { raw } from 'express';
import { Cabinet } from '../cabinets/cabinet.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { StorageModule } from '../storage/storage.module';
import { Task } from '../tasks/task.entity';
import { TasksModule } from '../tasks/tasks.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { AttachmentProcessingService } from './attachment-processing.service';
import { ChatAccessService } from './chat-access.service';
import { ChatAppController } from './chat-app.controller';
import { ChatAppService } from './chat-app.service';
import { ChatDigestService } from './chat-digest.service';
import { ChatDirectoryService } from './chat-directory.service';
import { ChatFilesService } from './chat-files.service';
import { ChatNotifyService } from './chat-notify.service';
import { ChatTasksService } from './chat-tasks.service';
import { ChatUploadController } from './chat-upload.controller';
import { ChatUploadSweeper } from './chat-upload-sweeper.service';
import { ChatUploadService } from './chat-upload.service';
import { ChatViewsService } from './chat-views.service';
import { ChatConfig } from './chat.config';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatFile } from './entities/chat-file.entity';
import { ChatMessageAttachment } from './entities/chat-message-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatReadCursor, ChatReadMark } from './entities/chat-read.entity';
import { ChatRoom } from './entities/chat-room.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChatRoom,
      ChatMessage,
      ChatFile,
      ChatAttachment,
      ChatMessageAttachment,
      ChatReadCursor,
      ChatReadMark,
      Cabinet,
      Task,
    ]),
    NotificationsModule,
    RealtimeModule,
    StorageModule,
    TasksModule,
    TelegramSenderModule,
    // Токен Mini App подписывается тем же секретом, что и вход на сайт. Свой
    // экземпляр — как в RealtimeModule: AuthModule JwtModule не экспортирует.
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [ChatController, ChatUploadController, ChatAppController],
  providers: [
    ChatConfig,
    ChatAccessService,
    ChatAppService,
    ChatDirectoryService,
    ChatViewsService,
    ChatNotifyService,
    ChatDigestService,
    ChatService,
    ChatTasksService,
    ChatFilesService,
    ChatUploadService,
    ChatUploadSweeper,
    AttachmentProcessingService,
    ChatGateway,
  ],
  exports: [ChatService, ChatAccessService, ChatDirectoryService, ChatConfig],
})
export class ChatModule implements NestModule {
  constructor(private readonly config: ChatConfig) {}

  /**
   * Часть файла приходит сырыми байтами. Глобальный JSON-парсер Nest такое
   * тело пропускает, поэтому свой парсер — ровно на этом маршруте и ровно на
   * размер части: больше он не примет, и лишнее не ляжет в память.
   */
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(
        raw({ type: 'application/octet-stream', limit: this.config.partBytes }),
      )
      .forRoutes({
        path: 'chat/uploads/:id/parts/:n',
        method: RequestMethod.PUT,
      });
  }
}
