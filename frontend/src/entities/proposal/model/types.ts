export type ProposalStatus = 'in_progress' | 'accepted' | 'rejected'

export interface ProposalAuthor {
  id: number
  username: string
  fullName: string | null
}

export interface Proposal {
  id: number
  description: string
  status: ProposalStatus
  createdAt: string
  author: ProposalAuthor
}

// Russian labels for each status, shown in the admin review list.
export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  in_progress: 'В работе',
  accepted: 'Принято',
  rejected: 'Отклонено',
}
