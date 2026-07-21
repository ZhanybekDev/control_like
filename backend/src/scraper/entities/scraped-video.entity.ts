import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

// One viral Reel found by a scrape task. Uniqueness is per-task, NOT global: the
// same reel can surface in several hashtag searches, and a global-unique videoId
// would bind it to whichever task found it first and hide it from the others.
@Entity('scraped_video')
@Unique(['taskId', 'videoId'])
export class ScrapedVideo {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  taskId: number;

  // Instagram media id/pk (or shortcode fallback).
  @Column()
  videoId: string;

  @Column({ type: 'varchar', nullable: true })
  shortcode: string | null;

  // Raw Instagram CDN thumbnail URL (not an SSI-served blob) — may be hotlinked.
  @Column({ type: 'varchar', nullable: true })
  previewUrl: string | null;

  @Column()
  author: string;

  @Column({ type: 'text', default: '' })
  description: string;

  // Instagram post URL (https://www.instagram.com/reel/<shortcode>/).
  @Column({ type: 'varchar', nullable: true })
  url: string | null;

  @Column({ type: 'timestamp', nullable: true })
  publishedAt: Date | null;

  // bigint (viral reels can exceed the int range); TypeORM returns these as strings.
  @Column({ type: 'bigint', default: 0 })
  views: string;

  @Column({ type: 'bigint', default: 0 })
  likes: string;

  @Column({ type: 'bigint', default: 0 })
  comments: string;

  @Column({ type: 'int', default: 0 })
  viralScore: number;

  @Column({ type: 'boolean', default: false })
  isViral: boolean;

  @Column({ type: 'boolean', default: false })
  isAd: boolean;

  // Heuristic: caption/location relates to Kyrgyzstan (SSI's context).
  @Column({ type: 'boolean', default: false })
  isKyrgyzstan: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
