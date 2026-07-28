import { apiGet, apiPatch, apiPost } from '@/shared/api'
import type { Proposal, ProposalStatus } from '../model/types'

export const proposalsApi = {
  create: (description: string): Promise<Proposal> =>
    apiPost<Proposal>('/proposals', { description }),
  // Admin-only.
  list: (signal?: AbortSignal): Promise<Proposal[]> =>
    apiGet<Proposal[]>('/proposals', { signal }),
  updateStatus: (id: number, status: ProposalStatus): Promise<Proposal> =>
    apiPatch<Proposal>(`/proposals/${id}`, { status }),
}
