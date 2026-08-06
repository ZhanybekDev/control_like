import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { CreateProposalDto } from './dto/create-proposal.dto';
import { UpdateProposalStatusDto } from './dto/update-proposal-status.dto';
import { Proposal, ProposalStatus } from './entities/proposal.entity';

// A proposal enriched with its author's display name for the admin review list.
export interface ProposalView {
  id: number;
  description: string;
  status: ProposalStatus;
  createdAt: Date;
  author: { id: number; username: string; fullName: string | null };
}

@Injectable()
export class ProposalsService {
  constructor(
    @InjectRepository(Proposal)
    private readonly repo: Repository<Proposal>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
  ) {}

  create(authorId: number, dto: CreateProposalDto): Promise<Proposal> {
    return this.repo.save(
      this.repo.create({ authorId, description: dto.description.trim() }),
    );
  }

  // Newest first, each with the author's full name (falling back to the login).
  async findAll(): Promise<ProposalView[]> {
    const [proposals, accounts] = await Promise.all([
      this.repo.find({
        relations: { author: true },
        order: { createdAt: 'DESC' },
      }),
      this.accounts.find({
        select: { username: true, telegramUsername: true, fullName: true },
      }),
    ]);

    const fullNameByLogin = new Map<string, string>();
    for (const account of accounts) {
      if (!account.fullName) continue;
      const login = (account.telegramUsername ?? account.username)
        .trim()
        .toLowerCase();
      if (!fullNameByLogin.has(login)) {
        fullNameByLogin.set(login, account.fullName);
      }
    }

    return proposals.map((proposal) => ({
      id: proposal.id,
      description: proposal.description,
      status: proposal.status,
      createdAt: proposal.createdAt,
      author: {
        id: proposal.author.id,
        username: proposal.author.username,
        fullName: fullNameByLogin.get(proposal.author.username) ?? null,
      },
    }));
  }

  async updateStatus(
    id: number,
    dto: UpdateProposalStatusDto,
  ): Promise<Proposal> {
    const proposal = await this.repo.findOne({ where: { id } });
    if (!proposal) {
      throw new NotFoundException(`Предложение #${id} не найдено`);
    }
    proposal.status = dto.status;
    return this.repo.save(proposal);
  }
}
