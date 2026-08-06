import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateProposalDto } from './dto/create-proposal.dto';
import { UpdateProposalStatusDto } from './dto/update-proposal-status.dto';
import { Proposal } from './entities/proposal.entity';
import { ProposalsService, ProposalView } from './proposals.service';

// Any authenticated user may leave a proposal; only admins list and moderate.
@UseGuards(RolesGuard)
@Controller('proposals')
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProposalDto,
  ): Promise<Proposal> {
    return this.proposals.create(user.id, dto);
  }

  @Roles('admin')
  @Get()
  findAll(): Promise<ProposalView[]> {
    return this.proposals.findAll();
  }

  @Roles('admin')
  @Patch(':id')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProposalStatusDto,
  ): Promise<Proposal> {
    return this.proposals.updateStatus(id, dto);
  }
}
