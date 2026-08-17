import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Account } from '../../accounts/entities/account.entity';

/**
 * Рабочий день сотрудника: приход с живым селфи и уход с отчётом.
 *
 * Времена — `timestamptz`, в отличие от остальной схемы проекта на наивном
 * `timestamp`. По этим значениям считают рабочие часы, а телефон сотрудника может
 * стоять в любом поясе; наивное время здесь означало бы табель, зависящий от
 * настроек устройства. Существующие таблицы намеренно не переводятся — это
 * отдельная задача.
 *
 * Вторую открытую смену не даёт создать частичный уникальный индекс
 * `one_open_shift` (см. миграцию), а не проверка в коде: между SELECT и INSERT
 * успевает вклиниться второй запрос от того же двойного тапа.
 */
@Entity()
export class Shift {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  accountId: number;

  // CASCADE — как у задач и предложений: в этом проекте сотрудника не удаляют, а
  // отключают через `isActive` (см. миграцию AddUserDisabledAt), поэтому расхождение
  // с остальной схемой было бы неожиданнее, чем согласие с ней.
  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account;

  @Index()
  @Column({ type: 'timestamptz', default: () => 'now()' })
  checkinAt: Date;

  @Column({ type: 'double precision', nullable: true })
  checkinLat: number | null;

  @Column({ type: 'double precision', nullable: true })
  checkinLon: number | null;

  // horizontal_accuracy в метрах, как его отдаёт браузер.
  @Column({ type: 'real', nullable: true })
  checkinAcc: number | null;

  // Относительный путь вида `2026/08/17/<uuid>.jpg`. Строится сервером: путь от
  // клиента открыл бы запись куда угодно.
  @Column({ type: 'text' })
  checkinPhoto: string;

  @Column({ type: 'inet', nullable: true })
  checkinIp: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  checkoutAt: Date | null;

  @Column({ type: 'double precision', nullable: true })
  checkoutLat: number | null;

  @Column({ type: 'double precision', nullable: true })
  checkoutLon: number | null;

  @Column({ type: 'inet', nullable: true })
  checkoutIp: string | null;

  // NULL — единственное представление «отчёта не было»: по нему же утренний вопрос
  // находит смену. Пустая строка создала бы второе представление того же состояния.
  @Column({ type: 'text', nullable: true })
  report: string | null;

  // Настоящий массив Postgres, не `simple-array` (тот хранит строку через запятую и
  // ломает запросы вида `'late' = ANY(flags)`).
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  flags: string[];

  @CreateDateColumn()
  createdAt: Date;
}
