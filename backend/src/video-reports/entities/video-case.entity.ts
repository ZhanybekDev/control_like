import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { CASE_NUMBER_MAX_LENGTH } from '../video-reports.constants';

/**
 * Дело, по которому судисполнитель снимает выезды.
 *
 * Номер — нормализованный (`normalizeCaseNumber`): «12-34 а» и «12-34  А»
 * одно дело. Строка появляется с первым видео по делу, а не при старте
 * записи: брошенная запись не должна заводить дел.
 */
@Entity('video_case')
@Unique('UQ_video_case_number', ['number'])
export class VideoCase {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: CASE_NUMBER_MAX_LENGTH })
  number: string;

  /** Дело закрыто: новые видео не принимаются, снятые можно удалить. */
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  /** Логин того, кто закрыл. */
  @Column({ type: 'varchar', nullable: true })
  closedBy: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
