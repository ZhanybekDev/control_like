import { ForbiddenException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FundContribution } from './entities/fund-contribution.entity';
import { FundSettingsService } from './fund-settings.service';
import { FundContributionsService } from './fund-contributions.service';

const CENTRAL = 'Центральный аппарат';
const OSH = 'ПССИ Ош';

function contribution(
  id: number,
  accountId: number,
  pssiName: string,
): FundContribution {
  return {
    id,
    period: '2026-08',
    accountId,
    account: { id: accountId, pssiName },
    receipt: Buffer.from(`receipt-${id}`),
    receiptMime: 'image/jpeg',
    paidAt: new Date('2026-08-03T09:12:00Z'),
    createdAt: new Date(),
  } as FundContribution;
}

describe('FundContributionsService', () => {
  let service: FundContributionsService;
  let rows: FundContribution[];
  let callerUnit: string;
  let lastUnitFilter: string | undefined;

  beforeEach(async () => {
    rows = [];
    callerUnit = CENTRAL;
    lastUnitFilter = undefined;

    // Мини-подделка query builder'а: запоминает, по какому ПССИ фильтровали,
    // и отдаёт подходящие строки.
    const queryBuilder = {
      addSelect: () => queryBuilder,
      innerJoin: () => queryBuilder,
      innerJoinAndSelect: () => queryBuilder,
      where: (_clause: string, params: Record<string, unknown>) => {
        if (typeof params.id === 'number') {
          queryBuilder.wantedId = params.id;
        }
        return queryBuilder;
      },
      andWhere: (_clause: string, params: Record<string, unknown>) => {
        if (typeof params.unit === 'string') lastUnitFilter = params.unit;
        return queryBuilder;
      },
      getMany: () =>
        Promise.resolve(
          rows.filter((row) => row.account.pssiName === lastUnitFilter),
        ),
      getOne: () =>
        Promise.resolve(
          rows.find((row) => row.id === queryBuilder.wantedId) ?? null,
        ),
      wantedId: undefined as number | undefined,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundContributionsService,
        {
          provide: getRepositoryToken(FundContribution),
          useValue: { createQueryBuilder: () => queryBuilder },
        },
        {
          provide: FundSettingsService,
          useValue: { callerPssiName: () => Promise.resolve(callerUnit) },
        },
      ],
    }).compile();

    service = module.get(FundContributionsService);
  });

  describe('listForCaller', () => {
    it('should filter by the caller own unit, not by anything the client sent', async () => {
      rows = [contribution(1, 10, CENTRAL), contribution(2, 20, OSH)];

      // Не-админ пытается запросить чужое подразделение — параметр игнорируется.
      const result = await service.listForCaller(
        'someone',
        false,
        '2026-08',
        OSH,
      );

      expect(lastUnitFilter).toBe(CENTRAL);
      expect(result.map((row) => row.accountId)).toEqual([10]);
    });

    it('should let an admin inspect a named unit', async () => {
      rows = [contribution(1, 10, CENTRAL), contribution(2, 20, OSH)];

      const result = await service.listForCaller('admin', true, '2026-08', OSH);

      expect(lastUnitFilter).toBe(OSH);
      expect(result.map((row) => row.accountId)).toEqual([20]);
    });

    it('should expose a hasReceipt flag rather than the bytes', async () => {
      rows = [contribution(1, 10, CENTRAL)];

      const [view] = await service.listForCaller('someone', false, '2026-08');

      expect(view).toEqual({
        id: 1,
        accountId: 10,
        paidAt: '2026-08-03T09:12:00.000Z',
        hasReceipt: true,
      });
      expect('receipt' in view).toBe(false);
    });
  });

  describe('receiptForCaller', () => {
    it('should return the receipt of a colleague from the same unit', async () => {
      rows = [contribution(1, 10, CENTRAL)];

      const receipt = await service.receiptForCaller('someone', false, 1);

      expect(receipt?.mime).toBe('image/jpeg');
    });

    // Главное: чек чужого подразделения — это чужие деньги и чужой документ.
    it('should refuse a receipt belonging to another unit', async () => {
      rows = [contribution(1, 20, OSH)];

      await expect(
        service.receiptForCaller('someone', false, 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should let an admin read any receipt', async () => {
      rows = [contribution(1, 20, OSH)];

      const receipt = await service.receiptForCaller('admin', true, 1);

      expect(receipt?.mime).toBe('image/jpeg');
    });

    it('should return null for a receipt that does not exist', async () => {
      rows = [];

      await expect(
        service.receiptForCaller('someone', false, 999),
      ).resolves.toBeNull();
    });
  });
});
