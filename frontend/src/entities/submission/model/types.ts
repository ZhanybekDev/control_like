export type SubmissionStatus =
  | 'awaiting_code'
  | 'awaiting_telegram'
  | 'pending'
  | 'approved'
  | 'rejected'

export interface AccountSubmission {
  id: number
  fullName: string
  whatsapp: string
  // Unit name ("Название ПССИ"). Was previously "Подразделение".
  pssiName: string
  position: string
  pin: string | null
  birthDate: string | null
  telegramUsername: string | null
  instagramUsername: string
  status: SubmissionStatus
  createdAt: string
  updatedAt: string
}

// Why a registration was refused (409 body `code`). Lets the form show the right
// screen: an already-filed request is reassuring news, not an error.
export type SubmissionConflictCode =
  | 'ALREADY_SUBMITTED'
  | 'ALREADY_REGISTERED'
  | 'INSTAGRAM_TAKEN'

// No date of birth: it is encoded in the ПИН (digits 2-9) and derived on the
// server, so sending it separately could only ever disagree with the ПИН.
export interface CreateSubmissionPayload {
  fullName: string
  whatsapp: string
  pssiName: string
  position: string
  pin: string
  // Пароль для входа. Задаётся при подаче, чтобы регистрация заканчивалась в
  // одну сессию: сервер хранит только его bcrypt-хэш и переносит на логин при
  // одобрении — временного пароля в переписке больше нет.
  password: string
  instagramUsername: string
}

// Response to a submission: the Telegram deep link the applicant must open to
// confirm, plus the token the UI polls for handshake completion.
export interface CreateSubmissionResult {
  token: string
  telegramLink: string
}

export interface SubmissionStatusResult {
  status: SubmissionStatus
}

// Verification reads the Instagram bio, so the applicant only identifies the
// login — there is no code to type in.
export interface VerifySubmissionPayload {
  instagramUsername: string
}

export interface RequestCodeResult {
  // The code the applicant must place in their Instagram bio (shown in the UI).
  code: string
  instagramUsername: string
}
