import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/entities/user.entity';

// Status values double as the labels shown in the UI, so they are stored as the
// Russian literals themselves rather than codes translated at the edge.
export const TASK_STATUSES = [
  'Новое',
  'В работе',
  'Выполнено',
  'Принято',
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

// The subset the assignee may set. «Принято» is the giver's alone and is
// terminal.
export const ASSIGNEE_STATUSES = [
  'Новое',
  'В работе',
  'Выполнено',
] as const satisfies readonly TaskStatus[];

/**
 * One task handed from one person to another.
 *
 * Three participants, all NOT NULL:
 * - `assignee` executes it and moves its status.
 * - `createdBy` typed it in.
 * - `assignedBy` is the giver — the one who owns the outcome and accepts it.
 *
 * Only two shapes are reachable (enforced in TasksService.create):
 * «я выдаю» — createdBy = assignedBy = actor, assignee is somebody else;
 * «мне выдали» — createdBy = assignee = actor, assignedBy is somebody else.
 */
@Entity('task')
export class Task {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'timestamp', nullable: true })
  deadline: Date | null;

  @Column({ type: 'varchar', default: 'Новое' })
  status: TaskStatus;

  @Index()
  @Column()
  assigneeId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'assigneeId' })
  assignee: User;

  @Index()
  @Column()
  createdById: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @Index()
  @Column()
  assignedById: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'assignedById' })
  assignedBy: User;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
