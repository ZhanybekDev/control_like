import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

/** Черновик → запланирована → отправляется → отправлена. Обратный ход один: отмена возвращает в черновик. */
export type CustomMailingStatus = 'draft' | 'scheduled' | 'sending' | 'sent';

/** «Всем сотрудникам» либо «выбранным ролям и подразделениям» — выбор явный, без пустого набора как синонима «всем». */
export type MailingAudienceKind = 'all' | 'filtered';

/**
 * Своя рассылка: текст, который администратор написал сам.
 *
 * Отличается от восьми системных всем: повод придумывает человек, аудиторию он
 * задаёт руками, а подписки `mail.*` на неё не действуют — просеивать список,
 * который только что выбрали, чужими галочками значило бы молча его урезать.
 *
 * Время отправки — `timestamptz`, и это отклонение от наивных `timestamp`
 * остальной схемы: «19:00 по Бишкеку» должно означать один и тот же момент
 * независимо от того, где стоит браузер автора. Перевод местного времени в
 * момент делает бэкенд, а сравнение в кроне идёт с текущим моментом
 * (`scheduledAt <= now()`), а не «минута в минуту»: тик, пришедшийся на
 * перезапуск контейнера, иначе потерял бы рассылку навсегда.
 */
@Entity('custom_mailing')
// По этой паре крон ищет наступившие: статус сужает до горстки строк, время
// упорядочивает их внутри.
@Index('IDX_custom_mailing_due', ['status', 'scheduledAt'])
export class CustomMailing {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  title: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'varchar' })
  audienceKind: MailingAudienceKind;

  // Настоящие массивы Postgres, не `simple-array`: тот хранит строку через
  // запятую, и подразделение с запятой в названии разорвалось бы надвое.
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  roleCodes: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  subdivisions: string[];

  @Column({ type: 'varchar', default: 'draft' })
  status: CustomMailingStatus;

  @Column({ type: 'timestamptz', nullable: true })
  scheduledAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  // Четыре разных числа, потому что чинятся они по-разному: «человека это
  // касается», «ему есть куда написать», «сообщение ушло», «Telegram не принял».
  @Column({ type: 'int', default: 0 })
  audienceCount: number;

  @Column({ type: 'int', default: 0 })
  reachableCount: number;

  @Column({ type: 'int', default: 0 })
  sentCount: number;

  @Column({ type: 'int', default: 0 })
  failedCount: number;

  // SET NULL, а не CASCADE: отправленная рассылка — история, и удаление автора
  // не должно её стирать. Кто именно написал, после этого неизвестно, но факт
  // отправки остаётся.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'createdById' })
  createdBy: User | null;

  @Column({ type: 'int', nullable: true })
  createdById: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
