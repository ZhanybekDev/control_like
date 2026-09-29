import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import { bigintAsNumber } from './bigint.transformer';
import type { AttachmentKind } from './chat-attachment.entity';

/**
 * Как файл лежит в хранилище: `br` — сжат Brotli и отдаётся как есть, с
 * `Content-Encoding: br`, а разжимает его браузер. Место на диске и трафик
 * экономятся одним и тем же сжатием.
 */
export const STORED_ENCODINGS = ['br'] as const;
export type StoredEncoding = (typeof STORED_ENCODINGS)[number];

/**
 * Готовый файл в хранилище — один на содержимое.
 *
 * Содержимое определяется SHA-256 итоговых байтов: фото уже пережато и без
 * метаданных, видео перекодировано, документ — как был. Два одинаковых
 * результата сходятся в одну строку и один объект, сколько бы раз и под
 * какими именами их ни отправляли. Вид входит в ключ: одни и те же байты,
 * отправленные фото и файлом, хранятся по-разному (у фото есть превью).
 *
 * `linkedAt` — когда на файл последний раз сослалась загрузка. Уборка не
 * трогает файл, к которому только что привязались, даже если ссылка ещё не
 * записана: так привязка и удаление не могут разминуться.
 */
@Entity('chat_file')
export class ChatFile {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ type: 'varchar', length: 8 })
  kind: AttachmentKind;

  @Column({ type: 'char', length: 64 })
  sha256: string;

  @Column({ type: 'varchar' })
  objectKey: string;

  @Column({ type: 'varchar', nullable: true })
  thumbKey: string | null;

  @Column({ type: 'varchar', nullable: true })
  posterKey: string | null;

  @Column({ type: 'varchar', length: 200 })
  mime: string;

  /** Размер содержимого — столько получит читатель. */
  @Column({ type: 'bigint', transformer: bigintAsNumber })
  size: number;

  /** Сколько объект занимает в хранилище; меньше `size`, если он сжат. */
  @Column({ type: 'bigint', transformer: bigintAsNumber })
  storedSize: number;

  @Column({ type: 'varchar', length: 8, nullable: true })
  encoding: StoredEncoding | null;

  @Column({ type: 'int', nullable: true })
  width: number | null;

  @Column({ type: 'int', nullable: true })
  height: number | null;

  @Column({ type: 'int', nullable: true })
  durationMs: number | null;

  @Column({ type: 'timestamptz' })
  linkedAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
