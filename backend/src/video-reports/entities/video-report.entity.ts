import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { Account } from '../../accounts/entities/account.entity';
import {
  LOCALITY_MAX_LENGTH,
  REGION_MAX_LENGTH,
  STREET_MAX_LENGTH,
} from '../video-reports.constants';
import { VideoCase } from './video-case.entity';

/**
 * Видеоотчёт о выезде.
 *
 * `id` выдаёт код (`randomUUID()`) до загрузки в хранилище: ключи объектов
 * строятся из него и известны до вставки строки, так что при сбое записи в
 * базу можно удалить ровно то, что успело лечь в MinIO.
 *
 * После удаления видео строка остаётся с `mediaDeletedAt` и пустыми ключами:
 * время, адрес и дело выезда — история, на которой стоит сводка КПД.
 */
@Entity('video_report')
@Unique('UQ_video_report_sessionId', ['sessionId'])
@Index('IDX_video_report_account_day', ['accountId', 'workDate'])
@Index('IDX_video_report_case', ['caseId'])
// Карта выездов и список руководства — по дню без сотрудника.
@Index('IDX_video_report_day', ['workDate'])
// Под список руководства — по `"startedAt" DESC`. Направление сортировки
// декоратор не выражает: индекс создаёт миграция `VideoReports`, а
// `synchronize: false` не даёт `migration:generate` его пересоздавать.
@Index('IDX_video_report_started', { synchronize: false })
export class VideoReport {
  @PrimaryColumn('uuid')
  id: string;

  @Column()
  accountId: number;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account;

  @Column()
  caseId: number;

  @ManyToOne(() => VideoCase, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caseId' })
  case: VideoCase;

  /** Сессия записи, по которой принят файл: одна сессия — одно видео. */
  @Column('uuid')
  sessionId: string;

  /** День старта записи в зоне приложения — а не день загрузки. */
  @Column({ type: 'date' })
  workDate: string;

  /** Серверное время старта сессии записи; оно же впечатано в кадр. */
  @Column({ type: 'timestamptz' })
  startedAt: Date;

  @Column({ type: 'varchar', length: REGION_MAX_LENGTH })
  region: string;

  @Column({ type: 'varchar', length: LOCALITY_MAX_LENGTH })
  locality: string;

  @Column({ type: 'varchar', length: STREET_MAX_LENGTH })
  street: string;

  /** Геопозиция выезда обязательна: без неё видео не принимается (422). */
  @Column({ type: 'double precision' })
  latitude: number;

  @Column({ type: 'double precision' })
  longitude: number;

  /** Точность геопозиции в метрах, округлённая. */
  @Column({ type: 'int' })
  accuracyM: number;

  @Column({ type: 'int' })
  durationMs: number;

  @Column({ type: 'int' })
  sizeBytes: number;

  @Column({ type: 'varchar', nullable: true })
  objectKey: string | null;

  @Column({ type: 'varchar', nullable: true })
  posterKey: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  mediaDeletedAt: Date | null;

  /** Логин того, кто удалил видео. */
  @Column({ type: 'varchar', nullable: true })
  mediaDeletedBy: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
