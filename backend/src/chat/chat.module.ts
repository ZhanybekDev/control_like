import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { raw } from 'express';
import { Cabinet } from '../cabinets/cabinet.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { StorageModule } from '../storage/storage.module';
import { Task } from '../tasks/task.entity';
import { ChatAccessService } from './chat-access.service';
import { ChatDirectoryService } from './chat-directory.service';
import { ChatNotifyService } from './chat-notify.service';
import { ChatUploadController } from './chat-upload.controller';
import { ChatUploadSweeper } from './chat-upload-sweeper.service';
import { ChatUploadService } from './chat-upload.service';
import { ChatViewsService } from './chat-views.service';
import { ChatConfig } from './chat.config';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatReadCursor, ChatReadMark } from './entities/chat-read.entity';
import { ChatRoom } from './entities/chat-room.entity';
import { MediaProcessingService } from './media-processing.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChatRoom,
      ChatMessage,
      ChatAttachment,
      ChatReadCursor,
      ChatReadMark,
      Cabinet,
      Task,
    ]),
    NotificationsModule,
    RealtimeModule,
    StorageModule,
  ],
  controllers: [ChatController, ChatUploadController],
  providers: [
    ChatConfig,
    ChatAccessService,
    ChatDirectoryService,
    ChatViewsService,
    ChatNotifyService,
    ChatService,
    ChatUploadService,
    ChatUploadSweeper,
    MediaProcessingService,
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
