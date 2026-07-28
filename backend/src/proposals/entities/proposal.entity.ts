import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

// 'in_progress' → «В работе» (default on submit), 'accepted' → «Принято»,
// 'rejected' → «Отклонено». The admin moves a proposal between these.
export const PROPOSAL_STATUSES = [
  'in_progress',
  'accepted',
  'rejected',
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

// A suggestion left by any authenticated user via the app-wide «Оставить
// предложение» button. Admins review them on the Configuration page.
@Entity('proposal')
export class Proposal {
  @PrimaryGeneratedColumn()
  id: number;

  @Column('text')
  description: string;

  @Column({ type: 'varchar', default: 'in_progress' })
  status: ProposalStatus;

  @Column()
  authorId: number;

  // Who submitted it. Deleting the user removes their proposals.
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorId' })
  author: User;

  @CreateDateColumn()
  createdAt: Date;
}
