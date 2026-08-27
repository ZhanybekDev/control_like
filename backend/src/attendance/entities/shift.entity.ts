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
 * Рабочий день сотрудника: приход с живым кадром и уход с отчётом (КПД).
 *
 * Времена — `timestamptz`, в отличие от остальной схемы проекта на наивном
 * `timestamp`. По этим значениям считают рабочие часы, а телефон сотрудника может
 * стоять в любом поясе; наивное время здесь означало бы табель, зависящий от
 * настроек устройства. Существующие таблицы намеренно не переводятся — это
 * отдельная задача.
 *
 * Отметиться можно один раз в календарный день — это держит уникальный индекс
 * `one_shift_per_day` по `(accountId, workDate)`, а не проверка в коде: между
 * SELECT и INSERT успевает вклиниться второй запрос от того же двойного тапа.
 * Частичный `one_open_shift` остался рядом: он про «одновременно открытая» и
 * ловит незакрытую смену за прошлый день.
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

  /**
   * Относительный путь вида `2026/08/27/<uuid>.jpg`. Строится сервером: путь от
   * клиента открыл бы запись куда угодно.
   *
   * `null` — законное состояние: смены, созданные за сутки без съёмки (август
   * 2026), кадра не имеют. Обязательность кадра для новых отметок держит
   * проверка на входе, а не `NOT NULL`, иначе шестнадцать существующих строк
   * пришлось бы заполнять выдуманным значением.
   */
  @Column({ type: 'text', nullable: true })
  checkinPhoto: string | null;

  /**
   * Чем является `report`: обычным текстом или документом редактора в JSON.
   *
   * Хранится явно, потому что три из четырёх путей записи идут из Telegram и
   * разметки не несут никогда. Угадывать формат по содержимому — значит однажды
   * сломать отчёт того, кто начал предложение с фигурной скобки.
   */
  @Column({ type: 'varchar', default: 'text' })
  reportFormat: 'text' | 'doc';

  /**
   * Календарный день смены в зоне приложения — день ПРИХОДА, а не ухода: смена
   * с 23:50 до 00:30 принадлежит тому дню, когда человек пришёл.
   *
   * Хранится, а не считается из `checkinAt` выражением в индексе: в Postgres
   * `timezone(text, timestamptz)` помечена STABLE, и в индекс её не положить.
   * Значение проставляет сервер из того же `now`, что и `checkinAt`, — два
   * источника времени разошлись бы в полночь.
   */
  @Column({ type: 'date' })
  workDate: string;

  @Column({ type: 'double precision', nullable: true })
  checkinLat: number | null;

  @Column({ type: 'double precision', nullable: true })
  checkinLon: number | null;

  // horizontal_accuracy в метрах, как его отдаёт браузер.
  @Column({ type: 'real', nullable: true })
  checkinAcc: number | null;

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
