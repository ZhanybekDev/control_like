import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { bigintAsNumber } from './bigint.transformer';

/**
 * Тред пары кабинетов. Пара упорядочена (`cabinetLowId < cabinetHighId`),
 * поэтому у «3↔10» ровно одна строка, с какой стороны её ни открывай.
 */
@Entity('chat_room')
export class ChatRoom {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  cabinetLowId: number;

  @Column({ type: 'int' })
  cabinetHighId: number;

  /** Номер, который получит следующее сообщение треда. */
  @Column({ type: 'bigint', transformer: bigintAsNumber })
  nextSeq: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastMessageAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
