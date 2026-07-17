import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { MonitoredPost } from './monitored-post.entity';

// One point in a post's like-count history. A row is written only when
// totalLikes changes (or on the very first check), so the timeline reflects
// real movements rather than every refresh.
@Entity('monitored_post_snapshot')
export class MonitoredPostSnapshot {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  monitoredPostId: number;

  @ManyToOne(() => MonitoredPost, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'monitoredPostId' })
  post: MonitoredPost;

  @Column({ type: 'int' })
  totalLikes: number;

  @Column({ type: 'int' })
  commentCount: number;

  // The moment the value was observed (mirrors the post's lastCheckedAt for
  // the check that produced this snapshot).
  @Column({ type: 'timestamp' })
  capturedAt: Date;
}
