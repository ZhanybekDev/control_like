import { useQuery } from '@tanstack/react-query'
import { proposalsApi } from '../api/proposals-api'

export const proposalKeys = {
  all: ['proposals'] as const,
}

// Admin-only review list. `enabled` lets a caller defer the fetch until the
// review modal is actually opened.
export function useProposals(enabled = true) {
  return useQuery({
    queryKey: proposalKeys.all,
    queryFn: ({ signal }) => proposalsApi.list(signal),
    enabled,
  })
}
