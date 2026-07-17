export type SubmissionStatus =
  | 'awaiting_code'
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

export interface CreateSubmissionPayload {
  fullName: string
  whatsapp: string
  pssiName: string
  position: string
  pin: string
  birthDate: string
  // Telegram is optional at registration.
  telegramUsername?: string
  instagramUsername: string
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
