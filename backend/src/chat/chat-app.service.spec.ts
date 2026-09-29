import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { buildInitDataForTest } from '../kpd/init-data.util';
import { CHAT_APP_SESSION_SECONDS, ChatAppService } from './chat-app.service';
import {
  ChatDirectoryService,
  type ChatPerson,
} from './chat-directory.service';

const BOT_TOKEN = '123456:TEST-TOKEN';

const PERSON: ChatPerson = {
  userId: 5,
  username: 'anna',
  accountId: 1,
  fullName: 'Анна',
  cabinetId: 3,
  language: 'ky',
  hasAvatar: false,
  telegramChatId: '42',
};

function signedInitData(): string {
  return buildInitDataForTest(
    { id: 42, first_name: 'Анна' },
    BOT_TOKEN,
    Math.floor(Date.now() / 1000),
  );
}

describe('ChatAppService', () => {
  let service: ChatAppService;
  const directory = { personByTelegram: jest.fn() };
  const jwt = { sign: jest.fn(() => 'signed-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ChatAppService,
        { provide: ChatDirectoryService, useValue: directory },
        { provide: JwtService, useValue: jwt },
        {
          provide: ConfigService,
          useValue: new ConfigService({ TELEGRAM_BOT_TOKEN: BOT_TOKEN }),
        },
      ],
    }).compile();
    service = module.get(ChatAppService);
  });

  it('should_refuse_a_signature_telegram_did_not_make', async () => {
    const forged = signedInitData().replace(/hash=[0-9a-f]+/, 'hash=00');
    await expect(service.open(forged)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(directory.personByTelegram).not.toHaveBeenCalled();
  });

  it('should_refuse_a_telegram_account_not_linked_to_an_employee', async () => {
    directory.personByTelegram.mockResolvedValueOnce(null);
    await expect(service.open(signedInitData())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(directory.personByTelegram).toHaveBeenCalledWith(42);
  });

  it('should_refuse_someone_without_a_cabinet', async () => {
    directory.personByTelegram.mockResolvedValueOnce({
      ...PERSON,
      cabinetId: null,
    });
    await expect(service.open(signedInitData())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  // Токен «только чат»: TokenScopeGuard не пустит его за пределы чата.
  it('should_issue_a_chat_only_token_in_the_language_of_the_card', async () => {
    directory.personByTelegram.mockResolvedValueOnce(PERSON);
    await expect(service.open(signedInitData())).resolves.toEqual({
      token: 'signed-token',
      session: { language: 'ky' },
    });
    expect(jwt.sign).toHaveBeenCalledWith(
      { sub: 5, username: 'anna', scope: 'chat' },
      { expiresIn: CHAT_APP_SESSION_SECONDS },
    );
  });
});
