import {
  Column,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintAsNumber } from './bigint.transformer';

/** Докуда человек дочитал тред. Одна строка на пару «тред — человек». */
@Entity('chat_read_cursor')
export class ChatReadCursor {
  @PrimaryColumn({ type: 'int' })
  roomId: number;

  @PrimaryColumn({ type: 'int' })
  userId: number;

  @Column({ type: 'bigint', transformer: bigintAsNumber })
  lastReadSeq: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

/**
 * Одно продвижение курсора: прочитаны сообщения `(fromSeq, toSeq]` в `readAt`.
 * Диапазоны одного человека не пересекаются — их пишет только `markRead` под
 * блокировкой строки курсора.
 */
@Entity('chat_read_mark')
export class ChatReadMark {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  roomId: number;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'bigint', transformer: bigintAsNumber })
  fromSeq: number;

  @Column({ type: 'bigint', transformer: bigintAsNumber })
  toSeq: number;

  @Column({ type: 'timestamptz' })
  readAt: Date;
}
