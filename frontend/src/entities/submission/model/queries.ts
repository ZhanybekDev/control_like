import { useQuery } from '@tanstack/react-query'
import { submissionsApi } from '../api/submissions-api'
import type { AccountSubmission } from './types'

export const submissionKeys = {
  all: ['submissions'] as const,
  list: () => [...submissionKeys.all, 'list'] as const,
}

export function useSubmissions() {
  return useQuery<AccountSubmission[]>({
    queryKey: submissionKeys.list(),
    queryFn: ({ signal }) => submissionsApi.list(signal),
  })
}
