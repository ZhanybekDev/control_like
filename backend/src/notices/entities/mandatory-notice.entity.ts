import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Account } from '../../accounts/entities/account.entity';
import { User } from '../../users/entities/user.entity';

/**
 * Обязательное уведомление: при входе человек видит его модальным окном,
 * закрыть которое можно только кнопкой «Сделал».
 *
 * Кому — по должностям (`positions`, значения справочника «Конфигурация →
 * Должность») и/или поимённо (`accountIds`, карточки сотрудников); только
 * тем, у кого есть логин на сайте. Получатели считаются вживую: сотрудник,
 * которому должность проставят завтра, тоже увидит уведомление. Снятое (`archivedAt`) больше
 * никому не показывается, но в списке остаётся — с тем, кто успел принять.
 */
@Entity('mandatory_notice')
export class MandatoryNotice {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  title: string;

  /** Произвольный текст; может быть пустым, если есть ссылка. */
  @Column({ type: 'text', default: '' })
  body: string;

  /** Ссылка, по которой человек переходит из уведомления; `null` — без неё. */
  @Column({ type: 'varchar', nullable: true })
  linkUrl: string | null;

  @Column({ type: 'varchar', array: true, default: () => "'{}'" })
  positions: string[];

  /** Сотрудники, выбранные поимённо (id карточек). */
  @Column({ type: 'int', array: true, default: () => "'{}'" })
  accountIds: number[];

  @Column({ type: 'int', nullable: true })
  createdById: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User | null;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  archivedAt: Date | null;

  /** `zoom` — Zoom-встреча: личные ссылки вместо «Сделал», отчёт из Zoom. */
  @Column({ type: 'varchar', default: 'regular' })
  kind: NoticeKind;

  @Column({ type: 'varchar', nullable: true })
  zoomMeetingId: string | null;

  /** Начало и конец встречи — из Zoom; окно показа — от начала − 30 минут. */
  @Column({ type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  /** Когда забран отчёт Zoom об участниках; `null` — ещё нет. */
  @Column({ type: 'timestamptz', nullable: true })
  zoomReportAt: Date | null;

  @Column({ type: 'text', nullable: true })
  zoomReportError: string | null;

  /** Заголовок и текст на кыргызском; `null` — на кыргызском сайте показывается русский. */
  @Column({ type: 'varchar', nullable: true })
  titleKy: string | null;

  @Column({ type: 'text', nullable: true })
  bodyKy: string | null;

  /**
   * Сверка состава: в окне — действующие сотрудники ПССИ получателя, вместо
   * «Сделал» — ответ «Список верный» / «Есть расхождения».
   */
  @Column({ type: 'boolean', default: false })
  pssiRoster: boolean;
}

export type NoticeKind = 'regular' | 'zoom';

/** Ответ на сверку состава ПССИ. */
export const NOTICE_ANSWERS = ['confirmed', 'mismatch'] as const;
export type NoticeAnswer = (typeof NOTICE_ANSWERS)[number];

/**
 * «Сделал» — отметка человека (карточки), а не логина: логин меняется вместе
 * с Telegram, а отчёт кадровику — про людей.
 */
@Entity('mandatory_notice_ack')
@Unique('UQ_mandatory_notice_ack', ['noticeId', 'accountId'])
export class MandatoryNoticeAck {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('IDX_mandatory_notice_ack_notice')
  @Column({ type: 'int' })
  noticeId: number;

  @ManyToOne(() => MandatoryNotice, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'noticeId' })
  notice: MandatoryNotice;

  @Column({ type: 'int' })
  accountId: number;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account;

  @CreateDateColumn()
  ackedAt: Date;

  /** Ответ на сверку состава ПССИ; у обычных уведомлений `null`. */
  @Column({ type: 'varchar', nullable: true })
  answer: NoticeAnswer | null;
}
