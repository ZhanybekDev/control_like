import { conflictCode } from '@/shared/api'
import type { SubmissionConflictCode } from './types'

const CONFLICT_CODES: readonly SubmissionConflictCode[] = [
  'ALREADY_SUBMITTED',
  'ALREADY_REGISTERED',
  'INSTAGRAM_TAKEN',
]

function isConflictCode(value: unknown): value is SubmissionConflictCode {
  return CONFLICT_CODES.includes(value as SubmissionConflictCode)
}

// Reads the `code` the registration endpoint puts in its 409 body. Returns null
// for any other failure, which the form still shows as an error.
export function submissionConflictCode(
  error: Error | null,
): SubmissionConflictCode | null {
  const code = conflictCode(error)
  return isConflictCode(code) ? code : null
}
