import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { bigintAsNumber } from './bigint.transformer';

export const MESSAGE_KINDS = [
  'text',
  'media',
  'file',
  'task',
  'system',
] as const;

export type MessageKind = (typeof MESSAGE_KINDS)[number];

/**
 * Событие треда, которое пишет сама система, а не человек. Текст строки
 * собирает клиент на языке читателя — поэтому в базе событие и параметры, а
 * не готовая фраза.
 */
export type SystemPayload = {
  event: 'task_status';
  taskId: number;
  taskTitle: string;
  status: string;
  actorName: string;
};

@Entity('chat_message')
export class ChatMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  roomId: number;

  @Column({ type: 'bigint', transformer: bigintAsNumber })
  seq: number;

  /** null — системная строка (или автор, чей логин удалён из базы). */
  @Column({ type: 'int', nullable: true })
  authorId: number | null;

  /** Кабинет автора в момент отправки: сторона треда, с которой сообщение ушло. */
  @Column({ type: 'int', nullable: true })
  authorCabinetId: number | null;

  @Column({ type: 'uuid' })
  clientId: string;

  @Column({ type: 'varchar', length: 8 })
  kind: MessageKind;

  @Column({ type: 'text', default: '' })
  body: string;

  @Column({ type: 'jsonb', nullable: true })
  payload: SystemPayload | null;

  @Column({ type: 'int', nullable: true })
  replyToId: number | null;

  @Column({ type: 'int', nullable: true })
  forwardedFromId: number | null;

  @Column({ type: 'int', nullable: true })
  forwardOriginAuthorId: number | null;

  @Column({ type: 'int', nullable: true })
  forwardOriginCabinetId: number | null;

  /**
   * Задача карточки. Без внешнего ключа: после удаления задачи номер остаётся,
   * и карточка по нему показывает «задача удалена».
   */
  @Column({ type: 'int', nullable: true })
  taskId: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  editedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
