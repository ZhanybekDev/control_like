import { useQuery } from '@tanstack/react-query'
import { submissionsApi } from '../api/submissions-api'
import type { AccountSubmission, SubmissionStatusResult } from './types'

const STATUS_POLL_INTERVAL_MS = 3000

export const submissionKeys = {
  all: ['submissions'] as const,
  list: () => [...submissionKeys.all, 'list'] as const,
  status: (token: string) => [...submissionKeys.all, 'status', token] as const,
}

export function useSubmissions() {
  return useQuery<AccountSubmission[]>({
    queryKey: submissionKeys.list(),
    queryFn: ({ signal }) => submissionsApi.list(signal),
  })
}

// Polls the Telegram-handshake status while the submission is still
// `awaiting_telegram`; stops as soon as it leaves that state (pending / rejected
// / approved), so it never loops forever.
export function useSubmissionStatus(token: string | null) {
  return useQuery<SubmissionStatusResult>({
    queryKey: submissionKeys.status(token ?? ''),
    queryFn: ({ signal }) => submissionsApi.getStatus(token as string, signal),
    enabled: token !== null,
    refetchInterval: (query) =>
      query.state.data?.status === 'awaiting_telegram'
        ? STATUS_POLL_INTERVAL_MS
        : false,
  })
}
