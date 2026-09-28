import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import { bigintAsNumber } from './bigint.transformer';

export const ATTACHMENT_KINDS = ['image', 'video', 'file'] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export type AttachmentStatus = 'uploading' | 'processing' | 'ready' | 'failed';

/**
 * Файл сообщения в MinIO.
 *
 * Живёт раньше сообщения: загрузка идёт частями, и строка нужна, чтобы
 * принимать части и потом собрать их (`s3UploadId`). Пока `messageId` пуст —
 * вложение ничьё, через сутки его вычищает `ChatUploadSweeper`.
 *
 * `objectKey` — то, что отдаётся как «оригинал». У видео и голоса после
 * обработки это уже перекодированный файл: исходник, который не играет в
 * Safari, никому не нужен.
 */
@Entity('chat_attachment')
export class ChatAttachment {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ type: 'int', nullable: true })
  messageId: number | null;

  /** Порядок в альбоме сообщения. */
  @Column({ type: 'smallint', default: 0 })
  position: number;

  @Column({ type: 'int' })
  uploaderId: number;

  @Column({ type: 'varchar', length: 8 })
  kind: AttachmentKind;

  @Column({ type: 'varchar', length: 12 })
  status: AttachmentStatus;

  @Column({ type: 'varchar' })
  objectKey: string;

  @Column({ type: 'varchar', nullable: true })
  thumbKey: string | null;

  @Column({ type: 'varchar', nullable: true })
  posterKey: string | null;

  @Column({ type: 'varchar', nullable: true })
  s3UploadId: string | null;

  @Column({ type: 'varchar', length: 200 })
  mime: string;

  @Column({ type: 'bigint', transformer: bigintAsNumber })
  size: number;

  @Column({ type: 'varchar', length: 255 })
  originalName: string;

  @Column({ type: 'int' })
  partSize: number;

  @Column({ type: 'int' })
  partCount: number;

  @Column({ type: 'int', nullable: true })
  width: number | null;

  @Column({ type: 'int', nullable: true })
  height: number | null;

  @Column({ type: 'int', nullable: true })
  durationMs: number | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  failureReason: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
