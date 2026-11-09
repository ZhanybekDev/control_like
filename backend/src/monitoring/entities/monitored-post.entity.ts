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

// Пост аккаунта компании под мониторингом. Снимок комментариев сопоставляется
// с текущим списком аккаунтов при чтении, поэтому «кто не прокомментировал»
// отражает актуальные аккаунты и между обновлениями.
@Entity('monitored_post')
export class MonitoredPost {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  shortcode: string;

  // ID публикации в официальном Instagram API. null — пост ещё не сопоставлен
  // с публикацией аккаунта компании.
  @Column({ type: 'varchar', nullable: true, unique: true })
  igMediaId: string | null;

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

  // Total comment count (with replies) reported by the official API.
  @Column({ type: 'int', default: 0 })
  commentCount: number;

  // Snapshot of comments left by our active accounts at the last check
  // (username lowercased, comment text, unix-seconds timestamp).
  @Column({ type: 'jsonb', default: () => "'[]'" })
  comments: MonitoredPostComment[];

  // Время последнего снимка комментариев из официального API (крон и
  // «Обновить»); null — комментарии ещё не проверялись, и пустой снимок тогда
  // значит «нет данных», а не «никто не написал».
  @Column({ type: 'timestamp', nullable: true })
  commentsCheckedAt: Date | null;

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
