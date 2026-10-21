import {
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  NotificationListQuery,
  type NotificationPage,
} from './dto/notification.view';
import { NotificationsService } from './notifications.service';

// Без @RequirePermission намеренно: колокольчик — личный, каждый видит только
// свои строки (все запросы ограничены userId сессии), и права на него нет у
// роли, как нет права на собственный профиль.
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('messages/:id')
  @Header('Cache-Control', 'no-store')
  message(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notifications.externalMessage(user.id, id);
  }

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: NotificationListQuery,
  ): Promise<NotificationPage> {
    return this.notifications.list(user.id, query.beforeId);
  }

  @Get('unread-count')
  async unreadCount(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ unreadCount: number }> {
    return { unreadCount: await this.notifications.unreadCount(user.id) };
  }

  @Post('read-all')
  async readAll(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ unreadCount: number }> {
    return { unreadCount: await this.notifications.markAllRead(user.id) };
  }

  @Post(':id/read')
  async read(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ unreadCount: number }> {
    return { unreadCount: await this.notifications.markRead(user.id, id) };
  }
}
