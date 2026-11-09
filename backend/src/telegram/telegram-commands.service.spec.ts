import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { MonitoringService } from '../monitoring/monitoring.service';
import { SubmissionsService } from '../submissions/submissions.service';
import { Account } from '../accounts/entities/account.entity';
import { TelegramCommandsService } from './telegram-commands.service';

const account = (over: Partial<Account>): Account => ({
  id: 1,
  username: 'john',
  fullName: null,
  telegramUsername: null,
  telegramChatId: null,
  phone: '+996509311322',
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('TelegramCommandsService', () => {
  let service: TelegramCommandsService;
  const accountsService = {
    create: jest.fn(),
    findAll: jest.fn(),
    remove: jest.fn(),
    linkTelegramChatByUsername: jest.fn(),
    linkTelegramChatByPhone: jest.fn(),
    linkTelegramChatByToken: jest.fn(),
  };
  const monitoringService = { getNonCommenters: jest.fn() };
  const submissionsService = { linkTelegram: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelegramCommandsService,
        { provide: AccountsService, useValue: accountsService },
        { provide: MonitoringService, useValue: monitoringService },
        { provide: SubmissionsService, useValue: submissionsService },
      ],
    }).compile();
    service = module.get(TelegramCommandsService);
  });

  describe('handleAdd', () => {
    it('should_add_account_with_phone_and_confirm', async () => {
      accountsService.create.mockResolvedValue(account({ username: 'jane' }));
      const reply = await service.handleAdd('jane +996509311322');
      expect(accountsService.create).toHaveBeenCalledWith({
        username: 'jane',
        phone: '+996509311322',
      });
      expect(reply).toContain('@jane');
    });

    it('should_strip_spaces_from_phone', async () => {
      accountsService.create.mockResolvedValue(account({ username: 'jane' }));
      await service.handleAdd('jane +996 509 311 322');
      expect(accountsService.create).toHaveBeenCalledWith({
        username: 'jane',
        phone: '+996509311322',
      });
    });

    it('should_report_usage_when_empty', async () => {
      const reply = await service.handleAdd('');
      expect(reply).toMatch(/\/add/);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_report_usage_when_phone_missing', async () => {
      const reply = await service.handleAdd('jane');
      expect(reply).toMatch(/\/add/);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_reject_invalid_username', async () => {
      const reply = await service.handleAdd('b@dname +996509311322');
      expect(reply).toMatch(/username/i);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_reject_invalid_phone', async () => {
      const reply = await service.handleAdd('jane 12345');
      expect(reply).toMatch(/телефон/i);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_report_duplicate', async () => {
      accountsService.create.mockRejectedValue(new ConflictException('dup'));
      const reply = await service.handleAdd('john +996509311322');
      expect(reply).toMatch(/уже/i);
    });
  });

  describe('handleList', () => {
    it('should_say_empty_when_no_accounts', async () => {
      accountsService.findAll.mockResolvedValue([]);
      const reply = await service.handleList();
      expect(reply).toMatch(/пуст/i);
    });

    it('should_list_accounts_with_status', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ id: 1, username: 'john', isActive: true }),
        account({ id: 2, username: 'jane', isActive: false }),
      ]);
      const reply = await service.handleList();
      expect(reply).toContain('@john');
      expect(reply).toContain('@jane');
    });
  });

  describe('handleRemove', () => {
    it('should_remove_existing_account', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ id: 7, username: 'john' }),
      ]);
      const reply = await service.handleRemove('JOHN');
      expect(accountsService.remove).toHaveBeenCalledWith(7);
      expect(reply).toMatch(/john/i);
    });

    it('should_report_not_found', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ username: 'john' }),
      ]);
      const reply = await service.handleRemove('ghost');
      expect(accountsService.remove).not.toHaveBeenCalled();
      expect(reply).toMatch(/не найден/i);
    });
  });

  describe('handleAdd with telegram', () => {
    it('should_pass_telegram_username_when_present', async () => {
      accountsService.create.mockResolvedValue(account({ username: 'jane' }));
      await service.handleAdd('jane +996509311322 @Jane_TG');
      expect(accountsService.create).toHaveBeenCalledWith({
        username: 'jane',
        phone: '+996509311322',
        telegramUsername: 'jane_tg',
      });
    });

    it('should_add_without_telegram_when_absent', async () => {
      accountsService.create.mockResolvedValue(account({ username: 'jane' }));
      await service.handleAdd('jane +996509311322');
      expect(accountsService.create).toHaveBeenCalledWith({
        username: 'jane',
        phone: '+996509311322',
      });
    });

    it('should_reject_invalid_telegram_username', async () => {
      const reply = await service.handleAdd('jane +996509311322 @bad');
      expect(reply).toMatch(/telegram/i);
      expect(accountsService.create).not.toHaveBeenCalled();
    });
  });

  describe('handleComments', () => {
    it('should_reject_non_instagram_url', async () => {
      const reply = await service.handleComments('https://example.com/x');
      expect(reply).toMatch(/instagram/i);
      expect(monitoringService.getNonCommenters).not.toHaveBeenCalled();
    });

    it('should_report_when_post_not_monitored', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: false,
        neverChecked: false,
        everyoneCommented: false,
        nonCommenters: [],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/не отслеживается/i);
    });

    it('should_report_that_comments_were_never_checked', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: true,
        neverChecked: true,
        everyoneCommented: false,
        nonCommenters: [],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/нет данных о комментариях/i);
      expect(reply).toMatch(/ближайшей синхронизации/i);
    });

    // Пустой снимок у проверенного поста — «никто из сотрудников не написал»,
    // а не «нет данных»: отвечать нужно списком, а не отговоркой.
    it('should_list_everyone_when_a_checked_post_has_no_colleague_comments', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: true,
        neverChecked: false,
        everyoneCommented: false,
        nonCommenters: [
          { username: 'jane', fullName: 'Jane', telegramUsername: 'jane_tg' },
        ],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).not.toMatch(/нет данных/i);
      expect(reply).toContain('@jane_tg');
    });

    it('should_tag_non_commenters_and_list_those_without_tg', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: true,
        neverChecked: false,
        everyoneCommented: false,
        nonCommenters: [
          { username: 'jane', fullName: 'Jane', telegramUsername: 'jane_tg' },
          { username: 'bob', fullName: 'Bob', telegramUsername: null },
        ],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toContain('@jane_tg');
      expect(reply).toContain('Без Telegram');
      expect(reply).toContain('Bob');
      expect(reply).toMatch(/оставить комментарий/i);
    });

    it('should_say_everyone_commented', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: true,
        neverChecked: false,
        everyoneCommented: true,
        nonCommenters: [],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/все.*оставили комментарий/i);
    });
  });

  describe('link prompts', () => {
    // Полей для ручного ввода Telegram в интерфейсе больше нет, поэтому /link —
    // единственный способ привязать или сменить аккаунт. Он обязан быть в
    // справке: у админов /start отвечает справкой и до привязки не доводит.
    it('should_advertise_link_in_the_help_text', () => {
      expect(service.helpText()).toContain('/link');
    });

    // Проверка лайков убрана целиком: справка не должна обещать команды,
    // которых бот больше не знает.
    it('should_not_advertise_the_removed_like_commands', () => {
      const help = service.helpText();
      expect(help).not.toContain('/check');
      expect(help).not.toContain('/notify');
      expect(help).not.toMatch(/лайк/i);
    });

    it('should_ask_for_the_phone_first', () => {
      expect(service.linkPromptText()).toMatch(/номер/i);
    });
  });

  describe('completeRegistration', () => {
    it('should_confirm_when_login_matches_an_account', async () => {
      accountsService.linkTelegramChatByUsername.mockResolvedValue(
        account({ username: 'jane', telegramChatId: '42' }),
      );
      const result = await service.completeRegistration('@Jane', 42, 'jane_tg');
      expect(accountsService.linkTelegramChatByUsername).toHaveBeenCalledWith(
        'jane',
        '42',
        'jane_tg',
      );
      expect(result.ok).toBe(true);
      expect(result.message).toMatch(/готово/i);
    });

    // Смена Telegram-аккаунта = повторная привязка: перезаписываем chatId и
    // хэндл, а не отказываем «уже зарегистрирован».
    it('should_rebind_an_account_that_is_already_linked', async () => {
      accountsService.linkTelegramChatByUsername.mockResolvedValue(
        account({ username: 'jane', telegramChatId: '99' }),
      );

      const result = await service.completeRegistration('jane', 99, 'new_tg');

      expect(accountsService.linkTelegramChatByUsername).toHaveBeenCalledWith(
        'jane',
        '99',
        'new_tg',
      );
      expect(result.ok).toBe(true);
    });

    it('should_report_error_when_login_not_found', async () => {
      accountsService.linkTelegramChatByUsername.mockResolvedValue(null);
      const result = await service.completeRegistration('ghost', 42, undefined);
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/не найден/i);
    });
  });

  describe('completeTelegramHandshake', () => {
    it('should_confirm_when_the_token_matches_a_parked_submission', async () => {
      submissionsService.linkTelegram.mockResolvedValue({ id: 1 });

      const result = await service.completeTelegramHandshake(
        'tok',
        42,
        'ivan_tg',
      );

      expect(submissionsService.linkTelegram).toHaveBeenCalledWith(
        'tok',
        42,
        'ivan_tg',
      );
      expect(result.ok).toBe(true);
      expect(result.message).toMatch(/подтверждена/i);
    });

    it('should_report_when_the_token_is_unknown_or_already_linked', async () => {
      submissionsService.linkTelegram.mockResolvedValue(null);

      const result = await service.completeTelegramHandshake(
        'nope',
        42,
        undefined,
      );

      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/недействительна|заново/i);
    });
  });

  describe('linkByPhone', () => {
    it('should_link_by_the_shared_number_without_asking_for_instagram', async () => {
      accountsService.linkTelegramChatByPhone.mockResolvedValue(
        account({ id: 7 }),
      );

      const result = await service.linkByPhone('+996509311322', 555, 'ivan_tg');

      expect(accountsService.linkTelegramChatByPhone).toHaveBeenCalledWith(
        '+996509311322',
        '555',
        'ivan_tg',
      );
      expect(result?.ok).toBe(true);
    });

    it('should_canonicalise_a_number_that_arrives_without_a_plus', async () => {
      // Telegram отдаёт номер то с «+», то без; в базе он всегда с «+», и без
      // приведения поиск не находил бы никого при живом сотруднике.
      accountsService.linkTelegramChatByPhone.mockResolvedValue(account({}));

      await service.linkByPhone('996 509 311 322', 555);

      expect(accountsService.linkTelegramChatByPhone).toHaveBeenCalledWith(
        '+996509311322',
        '555',
        undefined,
      );
    });

    it('should_give_up_so_the_bot_can_fall_back_to_instagram', async () => {
      // null — не ошибка, а сигнал «по номеру не вышло»: бот тогда спрашивает
      // Instagram, как раньше, и человек не остаётся без привязки.
      accountsService.linkTelegramChatByPhone.mockResolvedValue(null);

      await expect(
        service.linkByPhone('+996500000000', 555),
      ).resolves.toBeNull();
    });
  });

  describe('linkByToken', () => {
    it('should_link_straight_from_the_personal_link', async () => {
      // Ссылку получает уже вошедший сотрудник, поэтому бот ничего не
      // переспрашивает: ни номера, ни логина.
      accountsService.linkTelegramChatByToken.mockResolvedValue(account({}));

      const result = await service.linkByToken('tok123', 555, 'ivan_tg');

      expect(accountsService.linkTelegramChatByToken).toHaveBeenCalledWith(
        'tok123',
        '555',
        'ivan_tg',
      );
      expect(result?.ok).toBe(true);
    });

    it('should_step_aside_for_the_application_token', async () => {
      // Токенов два вида и по виду они неразличимы; `null` означает «не мой»,
      // и бот идёт прежним путём заявки с сайта.
      accountsService.linkTelegramChatByToken.mockResolvedValue(null);

      await expect(service.linkByToken('tok123', 555)).resolves.toBeNull();
    });
  });
});
