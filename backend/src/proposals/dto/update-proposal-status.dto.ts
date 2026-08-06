import { IsIn } from 'class-validator';
import { PROPOSAL_STATUSES } from '../entities/proposal.entity';
import type { ProposalStatus } from '../entities/proposal.entity';

export class UpdateProposalStatusDto {
  @IsIn(PROPOSAL_STATUSES)
  status: ProposalStatus;
}
