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

  // Telegram @username (optional), stored normalized (no '@', lowercase).
  @Column({ type: 'varchar', nullable: true })
  telegramUsername: string | null;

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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
