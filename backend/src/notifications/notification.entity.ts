import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export const NOTIFICATION_KINDS = [
  'chat_message',
  'task_assigned',
  'task_status',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const EXTERNAL_MESSAGE_KIND = 'external_message' as const;

/**
 * Строка колокольчика. Заголовок и текст готовые, на языке получателя: те же
 * строки уходят в Web Push и в Telegram.
 *
 * `groupKey` склеивает однотипные события (сообщения одного треда) в одну
 * непрочитанную строку — `count` растёт, текст показывает последнее.
 */
@Entity('notification')
export class Notification {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 32 })
  kind: NotificationKind | typeof EXTERNAL_MESSAGE_KIND;

  @Column({ type: 'varchar', length: 64, nullable: true })
  groupKey: string | null;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', default: '' })
  body: string;

  /** Путь внутри сайта, куда ведёт уведомление (`/chats/3`, `/tasks/12`). */
  @Column({ type: 'varchar', length: 300 })
  link: string;

  @Column({ type: 'int', default: 1 })
  count: number;

  @Column({ type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  tgDigestDueAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  tgDigestSentAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
