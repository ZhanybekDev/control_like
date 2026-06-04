import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { Account } from './entities/account.entity';

@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(Account)
    private readonly accountsRepository: Repository<Account>,
  ) {}

  private normalizeUsername(username: string): string {
    return username.trim().toLowerCase();
  }

  async create(dto: CreateAccountDto): Promise<Account> {
    const username = this.normalizeUsername(dto.username);
    await this.assertUsernameIsFree(username);

    const account = this.accountsRepository.create({
      username,
      fullName: dto.fullName ?? null,
      isActive: dto.isActive ?? true,
    });
    return this.accountsRepository.save(account);
  }

  findAll(): Promise<Account[]> {
    return this.accountsRepository.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: number): Promise<Account> {
    const account = await this.accountsRepository.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException(`Account #${id} not found`);
    }
    return account;
  }

  async update(id: number, dto: UpdateAccountDto): Promise<Account> {
    const account = await this.findOne(id);

    if (dto.username !== undefined) {
      const username = this.normalizeUsername(dto.username);
      if (username !== account.username) {
        await this.assertUsernameIsFree(username);
      }
      account.username = username;
    }
    if (dto.fullName !== undefined) {
      account.fullName = dto.fullName;
    }
    if (dto.isActive !== undefined) {
      account.isActive = dto.isActive;
    }

    return this.accountsRepository.save(account);
  }

  async remove(id: number): Promise<void> {
    const account = await this.findOne(id);
    await this.accountsRepository.remove(account);
  }

  private async assertUsernameIsFree(username: string): Promise<void> {
    const existing = await this.accountsRepository.findOne({
      where: { username },
    });
    if (existing) {
      throw new ConflictException(`Account "${username}" already exists`);
    }
  }
}
