import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Account } from '../../accounts/entities/account.entity';

/**
 * Одно отправленное оповещение руководителю — и основание для паузы до следующего.
 *
 * Пишется ТОЛЬКО после успешной доставки: неудача паузы не создаёт, иначе
 * молчащий бот заодно запретил бы повторить попытку.
 *
 * Строки не удаляются и не переиспользуются: это журнал, а не счётчик. Пауза
 * считается по последней строке пары, а вся история остаётся ответом на вопрос
 * «кто кого и когда дёргал», который задают уже после разговора.
 */
@Entity('org_nudge')
@Index('IDX_org_nudge_pair_sent_at', [
  'senderAccountId',
  'recipientAccountId',
  'sentAt',
])
export class OrgNudge {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  senderAccountId: number;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'senderAccountId' })
  sender: Account;

  @Column()
  recipientAccountId: number;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipientAccountId' })
  recipient: Account;

  @CreateDateColumn()
  sentAt: Date;
}
