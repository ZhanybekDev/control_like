import { useMutation, useQueryClient } from '@tanstack/react-query'
import { proposalsApi } from '../api/proposals-api'
import { proposalKeys } from './queries'
import type { Proposal, ProposalStatus } from './types'

export function useCreateProposal() {
  const qc = useQueryClient()
  return useMutation<Proposal, Error, string>({
    mutationFn: (description) => proposalsApi.create(description),
    onSuccess: () => qc.invalidateQueries({ queryKey: proposalKeys.all }),
  })
}

export function useUpdateProposalStatus() {
  const qc = useQueryClient()
  return useMutation<Proposal, Error, { id: number; status: ProposalStatus }>({
    mutationFn: ({ id, status }) => proposalsApi.updateStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: proposalKeys.all }),
  })
}
