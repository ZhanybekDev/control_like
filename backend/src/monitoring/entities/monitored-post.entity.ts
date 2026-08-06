import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// One comment left by a monitored account, as stored on the post.
export interface MonitoredPostComment {
  username: string;
  text: string;
  commentedAt: number;
}

// 'reel' = a clip (shown under the «Reels» tab); 'post' = a regular grid post.
export type MonitoredPostMediaType = 'post' | 'reel';

// A persisted Instagram post we keep checking. The likers snapshot is compared
// against the current account list on read, so the per-account result reflects
// the latest accounts even between refreshes.
@Entity('monitored_post')
export class MonitoredPost {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  shortcode: string;

  @Column()
  mediaId: string;

  @Column()
  postUrl: string;

  // Whether this is a regular post or a reel — drives the «Посты»/«Reels» tabs.
  @Column({ type: 'varchar', default: 'post' })
  mediaType: MonitoredPostMediaType;

  @Column({ type: 'text', nullable: true })
  caption: string | null;

  // Stored once so the preview survives the expiry of Instagram CDN URLs.
  // select:false keeps the blob out of list/detail queries.
  @Column({ type: 'bytea', nullable: true, select: false })
  thumbnail: Buffer | null;

  @Column({ type: 'varchar', nullable: true })
  thumbnailMime: string | null;

  @Column({ type: 'int', default: 0 })
  totalLikes: number;

  // Total comment count reported by Instagram media info at the last check.
  @Column({ type: 'int', default: 0 })
  commentCount: number;

  @Column({ type: 'int', default: 0 })
  likersFetched: number;

  // Lowercased usernames returned by the last likers fetch.
  @Column({ type: 'jsonb', default: () => "'[]'" })
  likers: string[];

  // Snapshot of comments left by our active accounts at the last check
  // (username lowercased, comment text, unix-seconds timestamp).
  @Column({ type: 'jsonb', default: () => "'[]'" })
  comments: MonitoredPostComment[];

  @Column({ type: 'timestamp', nullable: true })
  lastCheckedAt: Date | null;

  // When Instagram published the post (its `taken_at`). Drives newest-first
  // ordering of the list. null for legacy rows imported before this was
  // captured — those sort last until a refresh backfills them.
  @Column({ type: 'timestamp', nullable: true })
  takenAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
