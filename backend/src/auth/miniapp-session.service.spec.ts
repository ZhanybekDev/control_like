import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { UsersService } from '../users/users.service';
import { buildInitDataForTest } from './init-data.util';
import {
  MINIAPP_SESSION_SECONDS,
  MiniAppSessionService,
} from './miniapp-session.service';

const BOT_TOKEN = '123456:TEST-TOKEN';

const ACCOUNT = {
  id: 1,
  username: 'anna.insta',
  telegramUsername: 'Anna_K',
  fullName: 'Осмонова Анна',
  language: 'ky',
  isActive: true,
};

const USER = { id: 5, username: 'anna_k', disabledAt: null };

function signedInitData(): string {
  return buildInitDataForTest(
    { id: 42, first_name: 'Анна' },
    BOT_TOKEN,
    Math.floor(Date.now() / 1000),
  );
}

describe('MiniAppSessionService', () => {
  let service: MiniAppSessionService;
  const accounts = { findActiveByTelegramChatId: jest.fn() };
  const users = { findByUsername: jest.fn() };
  const jwt = { sign: jest.fn(() => 'signed-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        MiniAppSessionService,
        { provide: AccountsService, useValue: accounts },
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
        {
          provide: ConfigService,
          useValue: new ConfigService({ TELEGRAM_BOT_TOKEN: BOT_TOKEN }),
        },
      ],
    }).compile();
    service = module.get(MiniAppSessionService);
  });

  it('should_refuse_a_signature_telegram_did_not_make', async () => {
    const forged = signedInitData().replace(/hash=[0-9a-f]+/, 'hash=00');
    await expect(service.open(forged)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(accounts.findActiveByTelegramChatId).not.toHaveBeenCalled();
  });

  it('should_refuse_a_telegram_account_not_linked_to_an_employee', async () => {
    accounts.findActiveByTelegramChatId.mockResolvedValueOnce(null);
    await expect(service.open(signedInitData())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(accounts.findActiveByTelegramChatId).toHaveBeenCalledWith('42');
  });

  // Удалённый сотрудник: карточка на месте, логин отключён.
  it('should_refuse_an_employee_whose_login_is_disabled', async () => {
    accounts.findActiveByTelegramChatId.mockResolvedValueOnce(ACCOUNT);
    users.findByUsername.mockResolvedValueOnce({
      ...USER,
      disabledAt: new Date('2026-09-01T00:00:00Z'),
    });
    await expect(service.open(signedInitData())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  // Токен Mini App: TokenScopeGuard не пустит его за пределы КПД, заданий и
  // чатов. Логин ищется по той же формуле, по которой его заводят.
  it('should_issue_a_miniapp_token_in_the_language_of_the_card', async () => {
    accounts.findActiveByTelegramChatId.mockResolvedValueOnce(ACCOUNT);
    users.findByUsername.mockResolvedValueOnce(USER);
    await expect(service.open(signedInitData())).resolves.toEqual({
      token: 'signed-token',
      session: { userId: 5, fullName: 'Осмонова Анна', language: 'ky' },
    });
    expect(users.findByUsername).toHaveBeenCalledWith('anna_k');
    expect(jwt.sign).toHaveBeenCalledWith(
      { sub: 5, username: 'anna_k', scope: 'miniapp' },
      { expiresIn: MINIAPP_SESSION_SECONDS },
    );
  });

  // Кабинет нужен только чату: без него человек пишет КПД и ведёт задания.
  it('should_let_in_an_employee_without_a_cabinet', async () => {
    accounts.findActiveByTelegramChatId.mockResolvedValueOnce({
      ...ACCOUNT,
      cabinetId: null,
    });
    users.findByUsername.mockResolvedValueOnce(USER);
    await expect(service.open(signedInitData())).resolves.toMatchObject({
      token: 'signed-token',
    });
  });
});
