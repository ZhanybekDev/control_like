import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';
import { Proposal } from './entities/proposal.entity';

@Module({
  // Account is registered read-only so the review list can show each author's
  // full name (see findAssignable for the same pattern).
  imports: [TypeOrmModule.forFeature([Proposal, Account])],
  controllers: [ProposalsController],
  providers: [ProposalsService],
})
export class ProposalsModule {}
