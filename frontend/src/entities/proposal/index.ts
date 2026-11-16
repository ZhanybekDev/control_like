export type {
  Proposal,
  ProposalAuthor,
  ProposalStatus,
} from './model/types'
export { PROPOSAL_STATUS_LABELS, proposalStatusLabel } from './model/types'
export { useProposals, proposalKeys } from './model/queries'
export { useCreateProposal, useUpdateProposalStatus } from './model/mutations'
