import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// 'pending': created, not yet started. 'running': scrape in progress (progress
// advances). 'completed': finished OK. 'failed': errored (see `error`) — incl.
// an orphaned 'running' task reconciled after a process restart.
export type ScrapeTaskStatus = 'pending' | 'running' | 'completed' | 'failed';

// A request to scrape viral Instagram Reels for one hashtag / hot word. The scrape
// runs in-process (no queue); `status`/`progress` are polled by the frontend.
@Entity('scrape_task')
export class ScrapeTask {
  @PrimaryGeneratedColumn()
  id: number;

  // The hashtag / keyword, normalized (leading '#' stripped, trimmed, lowercased).
  @Column()
  hotWord: string;

  @Column({ type: 'varchar', default: 'pending' })
  status: ScrapeTaskStatus;

  @Column({ type: 'int', default: 0 })
  totalVideos: number;

  @Column({ type: 'int', default: 0 })
  processedVideos: number;

  // 0-100.
  @Column({ type: 'int', default: 0 })
  progress: number;

  @Column({ type: 'varchar', default: 'instagram' })
  platform: string;

  // Human-readable failure reason when `status = 'failed'`.
  @Column({ type: 'varchar', nullable: true })
  error: string | null;

  @Column({ type: 'timestamp', nullable: true })
  lastRunAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
