import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { Account } from '../accounts/entities/account.entity';
import { MailingRecipientsService } from './mailing-recipients.service';

describe('MailingRecipientsService', () => {
  let service: MailingRecipientsService;
  let accounts: { query: jest.Mock };

  beforeEach(async () => {
    accounts = { query: jest.fn().mockResolvedValue([]) };
    const module = await Test.createTestingModule({
      providers: [
        MailingRecipientsService,
        { provide: getRepositoryToken(Account), useValue: accounts },
      ],
    }).compile();
    service = module.get(MailingRecipientsService);
  });

  it('спрашивает получателей по коду рассылки', async () => {
    await service.recipientsFor('mail.contracts');

    const [, params] = accounts.query.mock.calls[0] as [string, unknown[]];
    expect(params[0]).toBe('mail.contracts');
  });

  /**
   * Подписка берётся только из `role_permission`. Роль с полным доступом
   * отвечает «да» на любое ПРАВО, но письмо — это не возможность, а выбор:
   * у неё такая же галочка, как у всех, и без неё письма нет.
   */
  it('отбирает по строке в role_permission, а не по признаку полного доступа', async () => {
    await service.recipientsFor('mail.contracts');

    const [sql] = accounts.query.mock.calls[0] as [string];
    expect(sql).toContain('role_permission');
    expect(sql).not.toContain('isSuperuser');
  });

  it('исключает отключённые логины и аккаунты без Telegram', async () => {
    await service.recipientsFor('mail.birthdays');

    const [sql] = accounts.query.mock.calls[0] as [string];
    expect(sql).toContain('u."disabledAt" IS NULL');
    expect(sql).toContain('a."telegramChatId" IS NOT NULL');
    expect(sql).toContain('a."isActive" = true');
  });

  /**
   * Ключ логина — `COALESCE(telegramUsername, username)`: именно так его заводит
   * `ensureLoginUser`. Сравнение через `OR` по двум столбцам недопустимо — ник в
   * Telegram может совпасть с ЛОГИНОМ другого сотрудника, и тогда аккаунт
   * сматчится на две строки `user`: письмо уйдёт дважды или не тому.
   */
  it('джойнит логин через COALESCE, а не через OR по двум столбцам', async () => {
    await service.recipientsFor('mail.contracts');

    const [sql] = accounts.query.mock.calls[0] as [string];
    expect(sql).toContain('COALESCE(a."telegramUsername", a."username")');
    expect(sql).not.toMatch(/OR\s+u\."username"/);
  });

  it('сужает до переданных аккаунтов', async () => {
    await service.recipientsFor('mail.checkin', [7, 8]);

    const [sql, params] = accounts.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('ANY($2::int[])');
    expect(params[1]).toEqual([7, 8]);
  });

  /**
   * Пустой список — это «никого», а не «всех».
   *
   * Без этой ветки напоминание отметиться ушло бы всей компании ровно в тот
   * день, когда отметились все: сузить запрос было бы нечем, и условие просто
   * исчезло бы из SQL.
   */
  it('пустой список получателей не превращается во «всех»', async () => {
    const recipients = await service.recipientsFor('mail.checkin', []);

    expect(recipients).toEqual([]);
    expect(accounts.query).not.toHaveBeenCalled();
  });

  it('отдаёт идентификатор аккаунта вместе с чатом', async () => {
    accounts.query.mockResolvedValue([{ accountId: 7, chatId: '555' }]);

    await expect(service.recipientsFor('mail.fund')).resolves.toEqual([
      { accountId: 7, chatId: '555' },
    ]);
  });

  it('отдаёт идентификаторы подписанных из переданного списка', async () => {
    accounts.query.mockResolvedValue([{ accountId: 7 }, { accountId: 9 }]);

    const ids = await service.subscribedIds('mail.kpd', [7, 8, 9]);

    expect([...ids].sort()).toEqual([7, 9]);
  });

  /**
   * «Роль отписана» и «человек не открыл бота» — разные вещи, и вызывающий про
   * вторую отчитывается сам. Спроси здесь про чат — и счётчик «без чата с
   * ботом» на странице мониторинга навсегда стал бы нулём.
   */
  it('подписка не требует чата с ботом', async () => {
    await service.subscribedIds('mail.kpd', [7]);

    const [sql] = accounts.query.mock.calls[0] as [string];
    expect(sql).not.toContain('telegramChatId');
  });

  it('пустой список кандидатов не превращается во «всех»', async () => {
    await expect(service.subscribedIds('mail.kpd', [])).resolves.toEqual(
      new Set(),
    );
    expect(accounts.query).not.toHaveBeenCalled();
  });
});
