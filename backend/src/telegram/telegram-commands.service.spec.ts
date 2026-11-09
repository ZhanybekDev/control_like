import { NotificationChannelService } from '../notifications/notification-channel.service';
import { ConflictException } from '@nestjs/common';
import { LoginTakenException } from '../accounts/login-taken.exception';
import { PhoneTakenException } from '../accounts/phone-taken.exception';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { LikesService, type LikeCheckResult } from '../likes/likes.service';
import { MonitoringService } from '../monitoring/monitoring.service';
import { SubmissionsService } from '../submissions/submissions.service';
import { Account } from '../accounts/entities/account.entity';
import { TelegramCommandsService } from './telegram-commands.service';
import { EDITABLE_TEXTS } from '../mailings/mailing-templates.catalog';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { renderTemplate } from '../mailings/template';

// Двойник службы шаблонов отдаёт ВСТРОЕННЫЙ текст из каталога. Благодаря этому
// проверки ниже сравнивают письма с теми же строками, что и до появления
// редактируемых текстов: если встроенный шаблон разойдётся с прежней
// константой, упадут именно они.
const templates = {
  render: jest.fn((code: string, values: Record<string, string>) =>
    renderTemplate(builtInBody(code), values),
  ),
};

function builtInBody(code: string): string {
  const text = EDITABLE_TEXTS.find((item) => item.code === code);
  if (!text) throw new Error(`Нет текста с кодом ${code}`);
  return text.body;
}

// Двойник возвращается к встроенному поведению перед каждым тестом: подменённый
// в одном тесте шаблон иначе достался бы и следующим — `clearAllMocks` чистит
// вызовы, но не подменённую реализацию.
beforeEach(() => {
  templates.render.mockImplementation(
    (code: string, values: Record<string, string>) =>
      renderTemplate(builtInBody(code), values),
  );
});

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
    linkTelegramChatByPhone: jest.fn(),
    linkTelegramChatByToken: jest.fn(),
  };
  const likesService = { check: jest.fn() };
  const monitoringService = { getNonCommenters: jest.fn() };
  const submissionsService = { linkTelegram: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelegramCommandsService,
        {
          provide: NotificationChannelService,
          useValue: { reachableAccountIds: () => Promise.resolve(new Set()) },
        },
        { provide: AccountsService, useValue: accountsService },
        { provide: LikesService, useValue: likesService },
        { provide: MonitoringService, useValue: monitoringService },
        { provide: SubmissionsService, useValue: submissionsService },
        { provide: MailingTemplatesService, useValue: templates },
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
      expect(reply).toBe('@john уже в списке');
    });

    // Занятый номер — тоже 409, но отвечать «@john уже в списке» было бы
    // неправдой: логин свободен, занят номер.
    it('should_report_a_phone_taken_by_another_active_employee', async () => {
      accountsService.create.mockRejectedValue(new PhoneTakenException());
      const reply = await service.handleAdd('john +996509311322');
      expect(reply).toBe(
        'Номер +996509311322 уже у другого действующего сотрудника.',
      );
    });

    // Ключ занят чужим Telegram-хэндлом или логином без карточки: «@john уже в
    // списке» отправило бы искать карточку, которой нет.
    it('should_report_a_login_key_taken_by_another_person', async () => {
      accountsService.create.mockRejectedValue(new LoginTakenException('john'));
      const reply = await service.handleAdd('john +996509311322');
      expect(reply).toBe('Логин @john уже занят другим сотрудником.');
    });

    it('should_name_the_telegram_key_when_the_card_comes_with_a_handle', async () => {
      accountsService.create.mockRejectedValue(
        new LoginTakenException('john_tg'),
      );
      const reply = await service.handleAdd('john +996509311322 @John_TG');
      expect(reply).toBe('Логин @john_tg уже занят другим сотрудником.');
    });
  });

  /**
   * Команда бота `/notify` и кнопка «Отправить напоминание» в мониторинге шлют
   * ОДНО И ТО ЖЕ письмо.
   *
   * Это единственное, что связывает два пути отправки: текст у них общий —
   * шаблон `mail.likes`. Захардкодь его в одном из них, и администратор,
   * переписавший напоминание, получит два разных письма у одних и тех же людей.
   */
  describe('buildPostNotification', () => {
    const POST = 'https://www.instagram.com/p/ABC123/';

    it('берёт текст из шаблона напоминания о лайках', async () => {
      templates.render.mockReturnValue('Свой текст напоминания');
      accountsService.findAll.mockResolvedValue([
        {
          username: 'ivan',
          fullName: 'Иван Иванов',
          isActive: true,
          telegramChatId: '100',
        },
      ]);

      const notification = await service.buildPostNotification(POST);

      expect(templates.render).toHaveBeenCalledWith(
        'mail.likes',
        expect.objectContaining({ ссылка: POST }),
      );
      expect(notification.recipients[0].text).toBe('Свой текст напоминания');
    });

    it('подставляет обращение по имени, а без ФИО — начинает с сути', async () => {
      accountsService.findAll.mockResolvedValue([
        {
          username: 'ivan',
          fullName: 'Иван Иванов',
          isActive: true,
          telegramChatId: '100',
        },
        {
          username: 'petr',
          fullName: null,
          isActive: true,
          telegramChatId: '200',
        },
      ]);

      const notification = await service.buildPostNotification(POST);

      expect(notification.recipients[0].text).toContain(
        'Здравствуйте, Иван Иванов!',
      );
      // «Здравствуйте, !» читалось бы как поломка, поэтому пустое имя убирает
      // всю строку обращения целиком.
      expect(notification.recipients[1].text).not.toContain('Здравствуйте');
      expect(notification.recipients[1].text).toContain(POST);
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

  describe('handleCheck', () => {
    const result: LikeCheckResult = {
      postUrl: 'https://www.instagram.com/p/AAA/',
      shortcode: 'AAA',
      mediaId: '1',
      totalLikes: 10,
      likersFetched: 10,
      checked: 2,
      likedCount: 1,
      results: [
        { id: 1, username: 'john', fullName: null, liked: true },
        { id: 2, username: 'jane', fullName: null, liked: false },
      ],
    };

    it('should_return_formatted_result', async () => {
      likesService.check.mockResolvedValue(result);
      const reply = await service.handleCheck(
        'https://www.instagram.com/p/AAA/',
      );
      expect(likesService.check).toHaveBeenCalledWith(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toContain('✅ @john');
      expect(reply).toContain('❌ @jane');
      expect(reply).toMatch(/1 из 2/);
    });

    it('should_reject_non_instagram_url', async () => {
      const reply = await service.handleCheck('https://example.com/x');
      expect(reply).toMatch(/instagram/i);
      expect(likesService.check).not.toHaveBeenCalled();
    });

    it('should_surface_instagram_error', async () => {
      likesService.check.mockRejectedValue(
        new Error('Instagram session expired'),
      );
      const reply = await service.handleCheck(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/Instagram session expired/);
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
        snapshotEmpty: false,
        everyoneCommented: false,
        nonCommenters: [],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/не отслеживается/i);
    });

    it('should_report_empty_snapshot', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: true,
        snapshotEmpty: true,
        everyoneCommented: false,
        nonCommenters: [],
      });
      const reply = await service.handleComments(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/нет данных о комментариях/i);
    });

    it('should_tag_non_commenters_and_list_those_without_tg', async () => {
      monitoringService.getNonCommenters.mockResolvedValue({
        postUrl: 'https://www.instagram.com/p/AAA/',
        found: true,
        snapshotEmpty: false,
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
        snapshotEmpty: false,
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

    it('should_ask_for_the_phone_first', () => {
      expect(service.linkPromptText()).toMatch(/номер/i);
    });
  });

  describe('completeTelegramHandshake', () => {
    it('should_confirm_when_the_token_matches_a_parked_submission', async () => {
      submissionsService.linkTelegram.mockResolvedValue({
        outcome: 'linked',
        submission: { id: 1 },
      });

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
      submissionsService.linkTelegram.mockResolvedValue({
        outcome: 'unknown_token',
      });

      const result = await service.completeTelegramHandshake(
        'nope',
        42,
        undefined,
      );

      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/недействительна|заново/i);
    });

    it('should_explain_that_only_a_kyrgyz_number_confirms_the_request', async () => {
      submissionsService.linkTelegram.mockResolvedValue({
        outcome: 'foreign_phone',
      });

      const result = await service.completeTelegramHandshake(
        'tok',
        42,
        '79161234567',
      );

      expect(result).toEqual({
        ok: false,
        message:
          'Подтвердить заявку можно только с кыргызского номера +996… — с ним вы будете входить в систему.',
      });
    });

    it('should_explain_that_the_number_belongs_to_an_active_employee', async () => {
      submissionsService.linkTelegram.mockResolvedValue({
        outcome: 'phone_taken',
      });

      const result = await service.completeTelegramHandshake(
        'tok',
        42,
        '996509311322',
      );

      expect(result).toEqual({
        ok: false,
        message:
          'Этот номер уже записан у действующего сотрудника, а номер — ключ входа в систему. Подтвердите заявку со своего номера или обратитесь к администратору.',
      });
    });

    // Подтверждение подменило бы номер заявки номером из Telegram, а с ним уже
    // лежит другая незавершённая заявка — второй на тот же ключ входа не будет.
    it('should_explain_that_another_request_already_carries_the_number', async () => {
      submissionsService.linkTelegram.mockResolvedValue({
        outcome: 'already_submitted',
      });

      const result = await service.completeTelegramHandshake(
        'tok',
        42,
        '996509311322',
      );

      expect(result).toEqual({
        ok: false,
        message:
          'С этим номером уже есть другая заявка — она ждёт проверки администратором, подтверждать эту не нужно. Если ту заявку подавали не вы, обратитесь к администратору.',
      });
    });
  });

  describe('buildPostNotification', () => {
    it('should_error_on_non_instagram_url', async () => {
      const result = await service.buildPostNotification('https://example.com');
      expect(result.error).toMatch(/instagram/i);
      expect(result.recipients).toEqual([]);
    });

    it('should_split_registered_and_not_registered_active_accounts', async () => {
      accountsService.findAll.mockResolvedValue([
        account({
          username: 'jane',
          fullName: 'Jane',
          telegramUsername: 'jane_tg',
          telegramChatId: '111',
        }),
        account({
          username: 'bob',
          telegramUsername: 'bob_tg',
          telegramChatId: null,
        }),
        account({ username: 'old', telegramChatId: '999', isActive: false }),
      ]);
      const result = await service.buildPostNotification(
        'https://www.instagram.com/p/AAA/',
      );
      expect(result.error).toBeUndefined();
      expect(result.recipients).toHaveLength(1);
      expect(result.recipients[0]).toMatchObject({
        chatId: '111',
        username: 'jane',
      });
      expect(result.recipients[0].text).toContain(
        'https://www.instagram.com/p/AAA/',
      );
      expect(result.recipients[0].text).toContain('Jane');
      expect(result.notRegistered).toEqual(['@bob_tg']);
    });
  });

  describe('linkByPhone', () => {
    it('should_link_by_the_shared_number_without_asking_for_instagram', async () => {
      accountsService.linkTelegramChatByPhone.mockResolvedValue({
        outcome: 'linked',
        account: account({ id: 7 }),
      });

      const result = await service.linkByPhone('+996509311322', 555, 'ivan_tg');

      expect(accountsService.linkTelegramChatByPhone).toHaveBeenCalledWith(
        '+996509311322',
        '555',
        'ivan_tg',
      );
      expect(result).toEqual({
        linked: true,
        message:
          '✅ Готово! Telegram привязан — можно вернуться на сайт. Теперь вам будут приходить напоминания.',
      });
    });

    it('should_canonicalise_a_number_that_arrives_without_a_plus', async () => {
      // Telegram отдаёт номер то с «+», то без; в базе он всегда с «+», и без
      // приведения поиск не находил бы никого при живом сотруднике.
      accountsService.linkTelegramChatByPhone.mockResolvedValue({
        outcome: 'linked',
        account: account({}),
      });

      await service.linkByPhone('996 509 311 322', 555);

      expect(accountsService.linkTelegramChatByPhone).toHaveBeenCalledWith(
        '+996509311322',
        '555',
        undefined,
      );
    });

    // Запасного пути по Instagram-логину нет: логины публичны, привязка по ним
    // захватывала чужой профиль. Человек узнаёт, что делать, — и не более.
    it('should_send_the_employee_to_the_administrator_when_the_number_is_unknown', async () => {
      accountsService.linkTelegramChatByPhone.mockResolvedValue({
        outcome: 'not_found',
      });

      await expect(service.linkByPhone('+996500000000', 555)).resolves.toEqual({
        linked: false,
        message:
          'Этот номер не нашёлся в списке сотрудников, поэтому привязать Telegram нельзя. Попросите администратора записать этот номер в вашу карточку и снова отправьте /link.',
      });
    });

    // Номер записан у нескольких действующих — по нему закрыт и вход. Человек
    // должен узнать, что дело в карточках, а не услышать «номер не нашёлся».
    it('should_say_the_number_is_shared_when_several_active_cards_carry_it', async () => {
      accountsService.linkTelegramChatByPhone.mockResolvedValue({
        outcome: 'ambiguous',
      });

      await expect(service.linkByPhone('+996509311322', 555)).resolves.toEqual({
        linked: false,
        message:
          'Этот номер записан сразу у нескольких сотрудников, поэтому привязать Telegram по нему нельзя. Попросите администратора исправить карточки, затем снова отправьте /link.',
      });
    });

    it.each(['not_found', 'ambiguous'] as const)(
      'should_not_ask_for_an_instagram_login_on_%s',
      async (outcome) => {
        accountsService.linkTelegramChatByPhone.mockResolvedValue({ outcome });

        const result = await service.linkByPhone('+996509311322', 555);

        expect(result.message).not.toMatch(/instagram/i);
        expect(result.message).toContain('/link');
      },
    );

    it('should_explain_a_handle_that_is_another_persons_login', async () => {
      accountsService.linkTelegramChatByPhone.mockRejectedValue(
        new LoginTakenException('victim_tg'),
      );

      await expect(
        service.linkByPhone('+996509311322', 555, 'Victim_TG'),
      ).resolves.toEqual({
        linked: false,
        message:
          'Ваш Telegram-username @victim_tg совпадает с логином другого сотрудника, поэтому привязка не выполнена. Смените или уберите username в настройках Telegram и отправьте /link снова, либо обратитесь к администратору.',
      });
    });

    it('should_not_swallow_other_errors', async () => {
      accountsService.linkTelegramChatByPhone.mockRejectedValue(
        new Error('db down'),
      );

      await expect(service.linkByPhone('+996509311322', 555)).rejects.toThrow(
        'db down',
      );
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

    // Не `null`: токен наш, и бот не должен принять его за заявку с сайта.
    it('should_refuse_with_an_explanation_when_the_handle_is_taken', async () => {
      accountsService.linkTelegramChatByToken.mockRejectedValue(
        new LoginTakenException('victim_tg'),
      );

      const result = await service.linkByToken('tok123', 555, 'victim_tg');

      // /link повёл бы в привязку по номеру, а не по ссылке: на этом пути
      // совет — открыть ссылку заново.
      expect(result).toEqual({
        ok: false,
        message:
          'Ваш Telegram-username @victim_tg совпадает с логином другого сотрудника, поэтому привязка не выполнена. Смените или уберите username в настройках Telegram и снова откройте ссылку привязки на сайте, либо обратитесь к администратору.',
      });
      expect(result?.message).not.toContain('/link');
    });

    it('should_not_swallow_other_errors', async () => {
      accountsService.linkTelegramChatByToken.mockRejectedValue(
        new Error('db down'),
      );

      await expect(service.linkByToken('tok123', 555)).rejects.toThrow(
        'db down',
      );
    });
  });
});
