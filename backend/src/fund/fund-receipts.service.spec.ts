import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { FundContribution } from './entities/fund-contribution.entity';
import { FundSettingsService } from './fund-settings.service';
import { FundReceiptsService } from './fund-receipts.service';

const CENTRAL = 'Центральный аппарат';
const RECEIPT = Buffer.from('receipt');

function account(id: number, pssiName = CENTRAL): Account {
  return { id, pssiName } as Account;
}

describe('FundReceiptsService', () => {
  let service: FundReceiptsService;
  let rows: FundContribution[];
  let sender: Account | null;
  let configured: { amount: number; qr: Buffer; qrMime: string } | null;
  const update = jest.fn(() => Promise.resolve());

  beforeEach(async () => {
    rows = [];
    sender = account(7);
    configured = { amount: 500, qr: Buffer.from('qr'), qrMime: 'image/png' };
    update.mockClear();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundReceiptsService,
        {
          provide: getRepositoryToken(FundContribution),
          useValue: {
            findOne: ({
              where,
            }: {
              where: { period: string; accountId: number };
            }) =>
              Promise.resolve(
                rows.find(
                  (row) =>
                    row.period === where.period &&
                    row.accountId === where.accountId,
                ) ?? null,
              ),
            create: (data: FundContribution) => data,
            save: (row: FundContribution) => {
              rows.push({ ...row, id: rows.length + 1 });
              return Promise.resolve(row);
            },
            update,
          },
        },
        {
          provide: AccountsService,
          useValue: { findByTelegramChatId: () => Promise.resolve(sender) },
        },
        {
          provide: FundSettingsService,
          useValue: { configuredFor: () => Promise.resolve(configured) },
        },
      ],
    }).compile();

    service = module.get(FundReceiptsService);
  });

  it('should record a receipt against the Bishkek period', async () => {
    // 31 июля 23:20 UTC — это уже 1 августа 05:20 в Бишкеке.
    const outcome = await service.record(
      '100',
      RECEIPT,
      'image/jpeg',
      new Date('2026-07-31T23:20:00Z'),
    );

    expect(outcome).toEqual({ status: 'recorded', period: '2026-08' });
    expect(rows).toHaveLength(1);
    expect(rows[0].accountId).toBe(7);
  });

  // Один chat id должен резолвиться ровно в одного человека; иначе чек ушёл бы
  // случайному коллеге.
  it('should refuse when the sender cannot be identified', async () => {
    sender = null;

    const outcome = await service.record(
      '100',
      RECEIPT,
      'image/jpeg',
      new Date('2026-08-01T03:30:00Z'),
    );

    expect(outcome).toEqual({ status: 'unknown-sender' });
    expect(rows).toEqual([]);
  });

  // Записать платёж по несуществующим реквизитам нельзя.
  it('should refuse when the unit has no configured collection', async () => {
    configured = null;

    const outcome = await service.record(
      '100',
      RECEIPT,
      'image/jpeg',
      new Date('2026-08-01T03:30:00Z'),
    );

    expect(outcome).toEqual({
      status: 'fund-not-configured',
      pssiName: CENTRAL,
    });
    expect(rows).toEqual([]);
  });

  it('should replace an existing receipt rather than duplicating it', async () => {
    rows = [
      {
        id: 1,
        period: '2026-08',
        accountId: 7,
        receipt: Buffer.from('old'),
        receiptMime: 'image/png',
        paidAt: new Date(),
        createdAt: new Date(),
      } as FundContribution,
    ];

    const outcome = await service.record(
      '100',
      RECEIPT,
      'image/jpeg',
      new Date('2026-08-01T03:30:00Z'),
    );

    expect(outcome).toEqual({ status: 'recorded', period: '2026-08' });
    expect(rows).toHaveLength(1);
    expect(update).toHaveBeenCalledWith(
      { id: 1 },
      expect.objectContaining({ receiptMime: 'image/jpeg' }),
    );
  });
});
