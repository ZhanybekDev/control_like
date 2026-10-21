import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';
import { WhenPresent } from '../../common/validation';
import {
  EXTERNAL_MESSAGE_KIND,
  type Notification,
  type NotificationKind,
} from '../notification.entity';

export interface NotificationView {
  id: number;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  count: number;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPage {
  items: NotificationView[];
  hasMore: boolean;
  unreadCount: number;
}

export function toNotificationView(row: Notification): NotificationView {
  if (row.kind === EXTERNAL_MESSAGE_KIND)
    throw new Error(
      'Личное внешнее сообщение не является строкой колокольчика',
    );
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    count: row.count,
    readAt: row.readAt === null ? null : row.readAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class NotificationListQuery {
  @WhenPresent()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beforeId?: number;
}
