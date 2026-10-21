import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// `awaiting_code`: form filled, a code was DM'd, waiting for the user to enter it
// (not yet in the moderation queue). `pending`: code verified, awaiting an admin.
export type SubmissionStatus =
  | 'awaiting_code'
  | 'awaiting_telegram'
  | 'pending'
  | 'approved'
  | 'rejected';

// A public self-registration request. Deliberately separate from the
// operational `account` table so untrusted public input never lands directly in
// the list that drives like-checking — the applicant first proves control of the
// Instagram login via a DM'd code, then an admin reviews and approves.
@Entity('account_submission')
export class AccountSubmission {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  fullName: string;

  // WhatsApp contact in Kyrgyzstan format (+996XXXXXXXXX).
  @Column()
  whatsapp: string;

  // Unit name ("Название ПССИ"). Was previously labelled "Подразделение".
  @Column()
  pssiName: string;

  @Column()
  position: string;

  // Kyrgyzstan personal ID number ("ПИН") — 14 digits. Nullable so legacy
  // submissions created before this field survive.
  @Column({ type: 'varchar', nullable: true })
  pin: string | null;

  // Date of birth ("Дата рождения") — ISO YYYY-MM-DD. Nullable for legacy submissions.
  @Column({ type: 'varchar', nullable: true })
  birthDate: string | null;

  // Telegram @username, captured by the bot during the deep-link handshake and
  // stored normalized (no '@', lowercase). Null until the applicant presses Start
  // (or when their Telegram account has no @username).
  @Column({ type: 'varchar', nullable: true })
  telegramUsername: string | null;

  // Numeric Telegram chat id, captured by the bot handshake. bigint to match the
  // sibling `account.telegramChatId` column; TypeORM returns bigint as a string.
  @Column({ type: 'bigint', nullable: true })
  telegramChatId: string | null;

  // Unguessable token embedded in the Telegram deep link (`?start=<token>`). The
  // bot resolves the submission by this token on Start. Kept after linking (the
  // frontend polls status by it); the status gate — not nulling — prevents replay.
  @Column({ type: 'varchar', nullable: true })
  telegramDeepLinkToken: string | null;

  // Instagram login, stored normalized (trimmed, lowercased).
  @Column()
  instagramUsername: string;

  @Column({ type: 'varchar', default: 'awaiting_code' })
  status: SubmissionStatus;

  // Code the applicant must place in their Instagram bio to prove ownership.
  // Not a secret (it is shown to them); the proof is that it appears in the bio.
  // Null once consumed (verified) or never set. select:false keeps it out of
  // list/detail queries.
  @Column({ type: 'varchar', nullable: true, select: false })
  verificationCode: string | null;

  @Column({ type: 'timestamp', nullable: true })
  codeExpiresAt: Date | null;

  @Column({ type: 'int', default: 0 })
  codeAttempts: number;

  @Column({ type: 'timestamp', nullable: true })
  codeSentAt: Date | null;

  // Пароль, выбранный при подаче заявки, — сразу bcrypt-хэш: до модерации строка
  // лежит в базе, и открытый пароль пережил бы в ней и отказ, и выгрузку.
  // При одобрении переезжает на логин, при отказе затирается.
  // Null у заявок, поданных до этой возможности: их одобряют по-старому.
  @Column({ type: 'varchar', nullable: true, select: false })
  passwordHash: string | null;

  @Column({ type: 'varchar', nullable: true, select: false })
  passwordCipher: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
