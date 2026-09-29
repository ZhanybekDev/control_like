import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { bigintAsNumber } from './bigint.transformer';
import { ChatFile } from './chat-file.entity';

export const ATTACHMENT_KINDS = ['image', 'video', 'file'] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export type AttachmentStatus = 'uploading' | 'processing' | 'ready' | 'failed';

export const ORIGINAL_NAME_MAX_CHARS = 255;

/** Куда S3 собирает части загрузки и откуда их читает обработка. */
export const UPLOADS_PREFIX = 'chat/uploads/';

export function uploadKeyOf(attachmentId: string): string {
  return `${UPLOADS_PREFIX}${attachmentId}`;
}

/**
 * Загрузка файла человеком: что он прислал и под каким именем.
 *
 * Строка появляется раньше сообщения. Файл идёт частями, и их нужно куда-то
 * принимать (`s3UploadId`), пока S3 не соберёт черновой объект
 * (`uploadKeyOf`). Обработка превращает черновик в готовый файл (`ChatFile`)
 * или находит уже готовый такой же и ссылается на него. После этого черновик
 * удаляется.
 *
 * В сообщения загрузка попадает ссылками (`ChatMessageAttachment`), поэтому
 * пересылка добавляет ссылку и ничего не копирует. `boundAt` — время первой
 * отправки. До неё загрузка остаётся черновиком загрузившего, брошенный
 * черновик через сутки убирает `ChatUploadSweeper`.
 */
@Entity('chat_attachment')
export class ChatAttachment {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ type: 'int' })
  uploaderId: number;

  @Column({ type: 'varchar', length: 8 })
  kind: AttachmentKind;

  @Column({ type: 'varchar', length: 12 })
  status: AttachmentStatus;

  /** Готовый файл; есть ровно у готовой загрузки. */
  @Column({ type: 'uuid', nullable: true })
  fileId: string | null;

  /** Загружается только по `relations: { file: true }`. */
  @ManyToOne(() => ChatFile, { nullable: true })
  @JoinColumn({
    name: 'fileId',
    foreignKeyConstraintName: 'FK_chat_attachment_file',
  })
  file?: ChatFile | null;

  /** SHA-256 присланных байтов: второй раз тот же исходник не обрабатывается. */
  @Column({ type: 'char', length: 64, nullable: true })
  sourceSha256: string | null;

  @Column({ type: 'varchar', nullable: true })
  s3UploadId: string | null;

  /** Тип, заявленный при загрузке. У готовой загрузки верен тип её файла. */
  @Column({ type: 'varchar', length: 200 })
  mime: string;

  /** Размер присланного: по нему сверяются части. */
  @Column({ type: 'bigint', transformer: bigintAsNumber })
  size: number;

  @Column({ type: 'varchar', length: ORIGINAL_NAME_MAX_CHARS })
  originalName: string;

  @Column({ type: 'int' })
  partSize: number;

  @Column({ type: 'int' })
  partCount: number;

  @Column({ type: 'varchar', length: 300, nullable: true })
  failureReason: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  boundAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
