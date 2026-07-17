import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InstagramService } from '../instagram/instagram.service';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { Account, DEFAULT_PSSI_NAME } from './entities/account.entity';
import { normalizeTelegramUsername } from '../common/telegram.constants';

// Settings key holding the Instagram account every login is expected to follow.
const SUBSCRIPTION_TARGET_KEY = 'subscription.target_username';

@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(Account)
    private readonly accountsRepository: Repository<Account>,
    private readonly instagram: InstagramService,
    private readonly settings: SettingsService,
    private readonly users: UsersService,
  ) {}

  private normalizeUsername(username: string): string {
    return username.trim().toLowerCase();
  }

  // A tracked person with a Telegram username gets an app login (created lazily,
  // idempotently). No Telegram username → no login.
  private async ensureLogin(account: Account): Promise<void> {
    if (account.telegramUsername) {
      await this.users.ensureForTelegramUsername(account.telegramUsername);
    }
  }

  async create(dto: CreateAccountDto): Promise<Account> {
    const username = this.normalizeUsername(dto.username);
    await this.assertUsernameIsFree(username);

    const account = this.accountsRepository.create({
      username,
      fullName: dto.fullName ?? null,
      pssiName: dto.pssiName ?? DEFAULT_PSSI_NAME,
      position: dto.position ?? null,
      pin: dto.pin ?? null,
      birthDate: dto.birthDate ?? null,
      telegramUsername: dto.telegramUsername ?? null,
      phone: dto.phone,
      isActive: dto.isActive ?? true,
    });
    const saved = await this.accountsRepository.save(account);
    await this.ensureLogin(saved);
    return saved;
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

  findByUsername(username: string): Promise<Account | null> {
    return this.accountsRepository.findOne({
      where: { username: this.normalizeUsername(username) },
    });
  }

  // Binds a Telegram chat id to the account with the given Instagram username
  // (entered by the user during bot registration). Also captures their Telegram
  // @username (for group mentions) when provided. Returns the updated account,
  // or null when no account carries that Instagram username.
  async linkTelegramChatByUsername(
    username: string,
    chatId: string,
    telegramUsername?: string,
  ): Promise<Account | null> {
    const account = await this.findByUsername(username);
    if (!account) {
      return null;
    }
    account.telegramChatId = chatId;
    if (telegramUsername) {
      account.telegramUsername = normalizeTelegramUsername(telegramUsername);
    }
    const saved = await this.accountsRepository.save(account);
    await this.ensureLogin(saved);
    return saved;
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
    if (dto.pssiName !== undefined) {
      account.pssiName = dto.pssiName;
    }
    if (dto.position !== undefined) {
      account.position = dto.position;
    }
    if (dto.pin !== undefined) {
      account.pin = dto.pin;
    }
    if (dto.birthDate !== undefined) {
      account.birthDate = dto.birthDate;
    }
    if (dto.telegramUsername !== undefined) {
      account.telegramUsername = dto.telegramUsername;
    }
    if (dto.phone !== undefined) {
      account.phone = dto.phone;
    }
    if (dto.isActive !== undefined) {
      account.isActive = dto.isActive;
    }

    const saved = await this.accountsRepository.save(account);
    await this.ensureLogin(saved);
    return saved;
  }

  async remove(id: number): Promise<void> {
    const account = await this.findOne(id);
    await this.accountsRepository.remove(account);
  }

  // Re-checks whether this one account follows the subscription target and
  // persists the result. Point-wise (one Instagram request) so statuses can be
  // refreshed card-by-card without a bulk sweep.
  async refreshSubscription(id: number): Promise<Account> {
    const account = await this.findOne(id);
    const target = this.settings.get(SUBSCRIPTION_TARGET_KEY)?.trim();
    if (!target) {
      throw new ServiceUnavailableException(
        'Целевой аккаунт для проверки подписки не настроен',
      );
    }
    account.isSubscribed = await this.instagram.isFollowerOf(
      target,
      account.username,
    );
    account.subscriptionCheckedAt = new Date();
    return this.accountsRepository.save(account);
  }

  private async assertUsernameIsFree(username: string): Promise<void> {
    const existing = await this.findByUsername(username);
    if (existing) {
      throw new ConflictException(`Account "${username}" already exists`);
    }
  }
}
