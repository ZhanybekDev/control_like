import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { TELEGRAM_SENDER } from '../telegram/telegram-sender';
import { OrgNudge } from './entities/org-nudge.entity';
import { OrgMetricsService } from './org-metrics.service';
import { OrgNudgeService } from './org-nudge.service';
import { OrgService } from './org.service';

const COOLDOWN_MINUTES = 60;
const NOW = new Date('2026-09-11T09:00:00Z');

const actor = (over: Partial<AuthenticatedUser> = {}): AuthenticatedUser => ({
  id: 1,
  username: 'director',
  role: 'director',
  roleName: 'Директор',
  permissions: ['org.notify'],
  isSuperuser: false,
  mustChangePassword: false,
  ...over,
});

const DIRECTOR = { id: 10, fullName: 'Директор Директоров' };
const RECIPIENT = {
  id: 20,
  fullName: 'Зам Замов',
  telegramChatId: '555',
  language: 'ru',
  positionId: 200,
};

describe('OrgNudgeService', () => {
  let service: OrgNudgeService;

  const nudges = {
    save: jest.fn(),
    // `create` у репозитория лишь собирает объект — подмена повторяет это,
    // иначе `save` получил бы undefined и тест проверял бы заглушку.
    create: jest.fn((row: Partial<OrgNudge>): Partial<OrgNudge> => row),
    query: jest.fn(),
    delete: jest.fn(),
    manager: { transaction: jest.fn() },
  };

  /**
   * Менеджер транзакции поверх тех же моков: место в журнале занимается под
   * замком на пару и одной транзакцией, но проверять надо те же вызовы.
   * Замок данных не читает, и мокам его отдавать незачем.
   */
  const manager = {
    query: (sql: string, parameters?: unknown[]): Promise<unknown[]> =>
      sql.includes('pg_advisory_xact_lock')
        ? Promise.resolve([])
        : (nudges.query(sql, parameters) as Promise<unknown[]>),
    create: (_entity: unknown, row: Partial<OrgNudge>) => nudges.create(row),
    save: (_entity: unknown, row: unknown) =>
      nudges.save(row) as Promise<OrgNudge>,
  };
  const accounts = { findOne: jest.fn() };
  const telegram = {
    isConfigured: jest.fn(),
    sendReminders: jest.fn(),
    sendPhotos: jest.fn(),
  };
  const org = { isAncestor: jest.fn() };
  const metrics = { forNodes: jest.fn() };
  const accountsService = { findByLoginUsername: jest.fn() };

  beforeEach(async () => {
    // `resetAllMocks` снимает и реализацию, заданную при объявлении, — поэтому
    // сборку объекта возвращаем здесь, иначе `save` получил бы undefined.
    jest.resetAllMocks();
    nudges.create.mockImplementation(
      (row: Partial<OrgNudge>): Partial<OrgNudge> => row,
    );
    nudges.manager.transaction.mockImplementation(
      (run: (manager: unknown) => unknown) => run(manager),
    );
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    org.isAncestor.mockResolvedValue(true);
    metrics.forNodes.mockResolvedValue([
      {
        positionId: RECIPIENT.positionId,
        own: { done: 1, total: 2 },
        subtree: { done: 34, total: 40 },
      },
    ]);
    accountsService.findByLoginUsername.mockResolvedValue(DIRECTOR);
    accounts.findOne.mockResolvedValue(RECIPIENT);
    nudges.query.mockResolvedValue([]);
    nudges.save.mockImplementation((row: { sentAt: Date }) =>
      Promise.resolve({ id: 1, ...row }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrgNudgeService,
        { provide: getRepositoryToken(OrgNudge), useValue: nudges },
        { provide: getRepositoryToken(Account), useValue: accounts },
        { provide: TELEGRAM_SENDER, useValue: telegram },
        { provide: OrgService, useValue: org },
        { provide: OrgMetricsService, useValue: metrics },
        { provide: AccountsService, useValue: accountsService },
        {
          provide: ConfigService,
          useValue: { get: () => String(COOLDOWN_MINUTES) },
        },
      ],
    }).compile();
    service = module.get(OrgNudgeService);
  });

  it('should_send_the_message_and_report_when_a_repeat_is_allowed', async () => {
    const result = await service.nudge(RECIPIENT.id, actor(), NOW);

    expect(telegram.sendReminders).toHaveBeenCalledWith([
      expect.objectContaining({ chatId: '555' }),
    ]);
    expect(result.sentAt).toEqual(NOW);
    expect(result.nextAllowedAt).toEqual(
      new Date(NOW.getTime() + COOLDOWN_MINUTES * 60_000),
    );
  });

  // Цифры собирает сервер: клиент не должен уметь написать сотруднику что угодно.
  it('should_put_the_subtree_numbers_into_the_message', async () => {
    await service.nudge(RECIPIENT.id, actor(), NOW);

    const [[[recipient]]] = telegram.sendReminders.mock.calls as [
      [[{ text: string }]],
    ];
    expect(recipient.text).toContain('34 из 40');
    expect(recipient.text).toContain(RECIPIENT.fullName);
    expect(recipient.text).toContain(DIRECTOR.fullName);
  });

  it('should_refuse_a_second_message_before_the_cooldown_is_over', async () => {
    // Предыдущее ушло десять минут назад — до повтора ещё пятьдесят.
    const tenMinutesAgo = new Date(NOW.getTime() - 10 * 60_000);
    nudges.query.mockResolvedValue([{ sentAt: tenMinutesAgo }]);

    const failure = await service
      .nudge(RECIPIENT.id, actor(), NOW)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(HttpException);
    const error = failure as HttpException;
    expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(error.getResponse()).toMatchObject({ retryAfterSeconds: 50 * 60 });
    expect(telegram.sendReminders).not.toHaveBeenCalled();
  });

  it('should_allow_a_repeat_once_the_cooldown_has_passed', async () => {
    const longAgo = new Date(NOW.getTime() - (COOLDOWN_MINUTES + 1) * 60_000);
    nudges.query.mockResolvedValue([{ sentAt: longAgo }]);

    await expect(
      service.nudge(RECIPIENT.id, actor(), NOW),
    ).resolves.toMatchObject({ sentAt: NOW });
    expect(telegram.sendReminders).toHaveBeenCalled();
  });

  it('should_refuse_when_the_sender_is_not_above_the_recipient', async () => {
    org.isAncestor.mockResolvedValue(false);

    await expect(
      service.nudge(RECIPIENT.id, actor(), NOW),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(telegram.sendReminders).not.toHaveBeenCalled();
  });

  // Полный доступ — это роль, которой доверено всё; требовать от неё места
  // в иерархии значило бы запереть администратора за справочником, который
  // он же и ведёт.
  it('should_let_a_superuser_notify_anyone', async () => {
    org.isAncestor.mockResolvedValue(false);

    await expect(
      service.nudge(RECIPIENT.id, actor({ isSuperuser: true }), NOW),
    ).resolves.toMatchObject({ sentAt: NOW });
    expect(org.isAncestor).not.toHaveBeenCalled();
  });

  it('should_refuse_when_the_sender_login_has_no_account_card', async () => {
    accountsService.findByLoginUsername.mockResolvedValue(null);

    await expect(
      service.nudge(RECIPIENT.id, actor(), NOW),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('should_report_the_missing_employee_apart_from_a_refusal', async () => {
    accounts.findOne.mockResolvedValue(null);

    await expect(service.nudge(999, actor(), NOW)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // Направление руководителя — поддерево его должности, а не он сам: метрики
  // спрашиваются по должности, чтобы смена человека на ней ничего не ломала.
  it('should_measure_the_subtree_of_the_recipient_position', async () => {
    await service.nudge(RECIPIENT.id, actor(), NOW);

    expect(metrics.forNodes).toHaveBeenCalledWith(
      [RECIPIENT.positionId],
      expect.any(String),
    );
  });

  // 422: дело в карточке получателя, а не в правах отправителя — без
  // должности у человека нет направления, о котором можно написать.
  it('should_refuse_a_recipient_who_is_not_placed_in_the_tree', async () => {
    accounts.findOne.mockResolvedValue({ ...RECIPIENT, positionId: null });

    await expect(
      service.nudge(RECIPIENT.id, actor(), NOW),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(telegram.sendReminders).not.toHaveBeenCalled();
  });

  // 422, а не 404: сотрудник есть, просто он не нажимал /start у бота, и
  // чинится это им самим.
  it('should_say_plainly_when_the_recipient_has_no_telegram', async () => {
    accounts.findOne.mockResolvedValue({ ...RECIPIENT, telegramChatId: null });

    const failure = await service
      .nudge(RECIPIENT.id, actor(), NOW)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnprocessableEntityException);
    expect((failure as UnprocessableEntityException).message).toContain(
      'Telegram',
    );
    expect(nudges.save).not.toHaveBeenCalled();
  });

  it('should_refuse_when_the_bot_has_no_token', async () => {
    telegram.isConfigured.mockReturnValue(false);

    await expect(
      service.nudge(RECIPIENT.id, actor(), NOW),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  // Молчащий бот не должен заодно запрещать повторить попытку.
  // Место в журнале занимается до отправки — иначе два нажатия подряд прошли
  // бы паузу оба. Неудачная отправка его освобождает, и пауза не начинается.
  it('should_not_start_a_cooldown_when_the_message_was_not_delivered', async () => {
    telegram.sendReminders.mockResolvedValue({ sent: 0, failed: 1 });

    await expect(
      service.nudge(RECIPIENT.id, actor(), NOW),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(nudges.delete).toHaveBeenCalledWith({ id: 1 });
  });

  describe('длительность паузы из конфига', () => {
    const build = async (
      value: string | undefined,
    ): Promise<OrgNudgeService> => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          OrgNudgeService,
          { provide: getRepositoryToken(OrgNudge), useValue: nudges },
          { provide: getRepositoryToken(Account), useValue: accounts },
          { provide: TELEGRAM_SENDER, useValue: telegram },
          { provide: OrgService, useValue: org },
          { provide: OrgMetricsService, useValue: metrics },
          { provide: AccountsService, useValue: accountsService },
          { provide: ConfigService, useValue: { get: () => value } },
        ],
      }).compile();
      return module.get(OrgNudgeService);
    };

    it('should_fall_back_to_the_documented_default_when_unset', async () => {
      const unset = await build(undefined);
      const result = await unset.nudge(RECIPIENT.id, actor(), NOW);
      expect(result.nextAllowedAt).toEqual(
        new Date(NOW.getTime() + 60 * 60_000),
      );
    });

    // Опечатка в конфиге не должна молча отключать защиту.
    it('should_fail_loudly_on_a_nonsense_value', async () => {
      await expect(build('пятнадцать')).rejects.toThrow(
        'ORG_NUDGE_COOLDOWN_MINUTES',
      );
    });

    it('should_fail_loudly_on_a_non_positive_value', async () => {
      await expect(build('0')).rejects.toThrow('ORG_NUDGE_COOLDOWN_MINUTES');
    });
  });
});
