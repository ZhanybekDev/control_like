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
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { Account } from './entities/account.entity';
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
      telegramUsername: dto.telegramUsername ?? null,
      phone: dto.phone,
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

  findByUsername(username: string): Promise<Account | null> {
    return this.accountsRepository.findOne({
      where: { username: this.normalizeUsername(username) },
    });
  }

  // Binds a Telegram chat id to the account whose phone matches the number the
  // user shared via the bot's "share contact" button. Also captures their
  // Telegram @username (for group mentions) when provided. Matching is done on
  // digits only, since Telegram sends the number without the leading '+'.
  // Returns the updated account, or null when no account carries that phone.
  async linkTelegramChatByPhone(
    phone: string,
    chatId: string,
    telegramUsername?: string,
  ): Promise<Account | null> {
    const digits = phone.replace(/\D/g, '');
    if (!digits) {
      return null;
    }
    const accounts = await this.accountsRepository.find();
    const account = accounts.find((a) => a.phone.replace(/\D/g, '') === digits);
    if (!account) {
      return null;
    }
    account.telegramChatId = chatId;
    if (telegramUsername) {
      account.telegramUsername = normalizeTelegramUsername(telegramUsername);
    }
    return this.accountsRepository.save(account);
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
    if (dto.telegramUsername !== undefined) {
      account.telegramUsername = dto.telegramUsername;
    }
    if (dto.phone !== undefined) {
      account.phone = dto.phone;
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
