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
import { Cabinet } from '../../cabinets/cabinet.entity';
import { OrgPosition } from '../../org/entities/org-position.entity';
import { ConfigOption } from '../../config-options/entities/config-option.entity';

// Default unit ("Название ПССИ") applied to accounts created without one —
// existing rows are backfilled to this in the migration, and the bot's /add
// and submission approval paths inherit it via the column default.
export const DEFAULT_PSSI_NAME = 'Центральный аппарат';

@Entity()
export class Account {
  @PrimaryGeneratedColumn()
  id: number;

  // Instagram login, stored normalized (trimmed, lowercased). Must be unique.
  @Column({ unique: true })
  username: string;

  @Column({ type: 'varchar', nullable: true })
  fullName: string | null;

  // Unit / department name ("Название ПССИ"). Never null: defaults to the
  // central office when not provided.
  @Column({ type: 'varchar', default: DEFAULT_PSSI_NAME })
  pssiName: string;

  /** Каноническое подразделение из страницы «Конфигурация». */
  @Index('IDX_account_subdivision')
  @Column({ type: 'int' })
  subdivisionId: number;

  @ManyToOne(() => ConfigOption, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'subdivisionId',
    foreignKeyConstraintName: 'FK_account_subdivision',
  })
  subdivision: ConfigOption;

  // Job title ("Должность"). null = not captured (legacy rows and accounts added
  // via the bot's /add). Carried over from the submission on approval.
  @Column({ type: 'varchar', nullable: true })
  position: string | null;

  // Kyrgyzstan personal identification number — 14 digits, stored as string.
  // null = not captured (legacy rows and bot/submission-created accounts).
  // Unique across accounts (see UQ_account_pin) so a PIN maps to one login;
  // multiple NULLs are allowed.
  @Column({ type: 'varchar', nullable: true, unique: true })
  pin: string | null;

  // Date of birth ("Дата рождения") — ISO "YYYY-MM-DD", stored as string.
  // null = not captured.
  @Column({ type: 'varchar', nullable: true })
  birthDate: string | null;

  // Telegram @username for group mentions. Stored without '@', lowercased.
  // null = not set (can't be tagged in the group).
  @Column({ type: 'varchar', nullable: true })
  telegramUsername: string | null;

  // Avatar photo bytes, uploaded by an admin. select:false keeps the blob out of
  // list/detail queries — it is served only via the dedicated avatar endpoint.
  @Column({ type: 'bytea', nullable: true, select: false })
  avatar: Buffer | null;

  // MIME type of the stored avatar; also the "has avatar" flag (null = none).
  // Kept selectable so list queries can report hasAvatar without loading bytes.
  @Column({ type: 'varchar', nullable: true })
  avatarMime: string | null;

  // Numeric Telegram chat id, captured when the user presses /start in the
  // bot's DM. Required to send a direct message (a bot can't DM by @username).
  // null = the user hasn't started the bot yet. Stored as string (bigint).
  @Column({ type: 'bigint', nullable: true })
  telegramChatId: string | null;

  // Contact phone in Kyrgyzstan format (+996XXXXXXXXX). Required.
  @Column()
  phone: string;

  // Одноразовый токен для ссылки «привязать Telegram», выдаваемой уже
  // авторизованному сотруднику. Гасится сразу после привязки: ссылка, которая
  // работает второй раз, остаётся в переписке ключом к чужому профилю.
  @Column({ type: 'varchar', nullable: true, unique: true })
  telegramLinkToken: string | null;

  @Column({ type: 'timestamp', nullable: true })
  telegramLinkTokenExpiresAt: Date | null;

  @Column({ default: true })
  isActive: boolean;

  // Признак работы по контракту. Он относится к карточке сотрудника, а не к
  // роли входа: контрактником может быть человек с любой ролью и в любом
  // подразделении. Новые и существующие карточки по умолчанию штатные.
  @Column({ default: false })
  isContractor: boolean;

  // Показывать ли Instagram-логин коллегам в справочнике. Выбор самого
  // сотрудника: аккаунт личный, а справочник видит вся организация.
  // Администратора это не касается — ему логин нужен как ключ входа.
  @Column({ default: true })
  showsInstagram: boolean;

  // Язык, на котором система говорит с этим сотрудником: интерфейс сайта и,
  // главное, сообщения бота. Хранится здесь, потому что адресат бота — карточка,
  // а не логин: логина у сотрудника может не быть.
  @Column({ type: 'varchar', length: 2, default: 'ru' })
  language: string;

  // Откомандирование: куда и на какой срок сотрудник уехал работать.
  //
  // Родное подразделение остаётся в `pssiName` — из него человек уехал и в него
  // вернётся; принимающее живёт здесь и решает, по какому графику считать его
  // смену и в чью ленту КПД он попадёт. Пустой `secondedUntil` при заполненном
  // `secondedTo` — командировка без названного срока возврата.
  //
  // Даты строками ISO, как `birthDate`: у календарной даты нет часового пояса.
  @Column({ type: 'varchar', nullable: true })
  secondedTo: string | null;

  @Column({ type: 'varchar', nullable: true })
  secondedFrom: string | null;

  @Column({ type: 'varchar', nullable: true })
  secondedUntil: string | null;

  // Должность в оргструктуре — узел дерева `org_position`, к которому человек
  // прикреплён. Подчинение идёт между должностями, а не между людьми: уйдёт
  // руководитель — его место с подчинёнными останется, и преемник его займёт.
  //
  // Место персональное — один человек, не больше: это держит уникальный
  // частичный индекс, а не код. Он же служит поиском держателя по должности.
  //
  // Не редактируется руками: выводится из пары (`pssiName`, `position`) при
  // каждой записи этих полей (`org/position-resolver.ts`). `null` — должность
  // не проставлена, и в дереве такого человека нет; кадровику он показан
  // отдельным списком.
  //
  // `ON DELETE SET NULL`: удаление должности не уносит карточку сотрудника.
  @Index('UQ_account_position_holder', {
    unique: true,
    where: '"positionId" IS NOT NULL',
  })
  @Column({ type: 'int', nullable: true })
  positionId: number | null;

  @ManyToOne(() => OrgPosition, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'positionId' })
  orgPosition: OrgPosition | null;

  // Кабинет, в котором человек сидит, — от него зависит, чью переписку он
  // видит. Ровно один или ни одного: без кабинета чата у человека нет.
  // Проставляет кадровик в карточке; пересадка действует сразу — открытые
  // соединения чата переподключаются к новому кабинету.
  @Column({ type: 'int', nullable: true })
  cabinetId: number | null;

  @ManyToOne(() => Cabinet, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'cabinetId' })
  cabinet: Cabinet | null;

  // Whether this account follows the subscription target. null = never checked.
  @Column({ type: 'boolean', nullable: true })
  isSubscribed: boolean | null;

  // When the subscription status was last refreshed (null = never).
  @Column({ type: 'timestamp', nullable: true })
  subscriptionCheckedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
