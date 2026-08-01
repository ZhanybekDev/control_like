import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListContributionsQuery } from './dto/list-contributions.query';
import { FundContribution } from './entities/fund-contribution.entity';
import { FundContributionsService } from './fund-contributions.service';

function contribution(id: number, accountId: number): FundContribution {
  return {
    id,
    period: '2026-08',
    accountId,
    receipt: Buffer.from(`receipt-${id}`),
    receiptMime: 'image/jpeg',
    paidAt: new Date('2026-08-03T09:12:00Z'),
    createdAt: new Date(),
  } as FundContribution;
}

describe('FundContributionsService', () => {
  let service: FundContributionsService;
  let rows: FundContribution[];
  let requestedPeriod: string | undefined;
  let wantedId: number | undefined;

  beforeEach(async () => {
    rows = [];
    requestedPeriod = undefined;
    wantedId = undefined;

    const queryBuilder = {
      addSelect: () => queryBuilder,
      where: (_clause: string, params: Record<string, unknown>) => {
        if (typeof params.id === 'number') wantedId = params.id;
        return queryBuilder;
      },
      getOne: () =>
        Promise.resolve(rows.find((row) => row.id === wantedId) ?? null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundContributionsService,
        {
          provide: getRepositoryToken(FundContribution),
          useValue: {
            find: ({ where }: { where: { period: string } }) => {
              requestedPeriod = where.period;
              return Promise.resolve(
                rows.filter((row) => row.period === where.period),
              );
            },
            createQueryBuilder: () => queryBuilder,
          },
        },
      ],
    }).compile();

    service = module.get(FundContributionsService);
  });

  it('should list every contribution of the requested period', async () => {
    rows = [contribution(1, 10), contribution(2, 20)];

    const result = await service.listForPeriod('2026-08');

    expect(requestedPeriod).toBe('2026-08');
    expect(result.map((row) => row.accountId)).toEqual([10, 20]);
  });

  it('should not leak contributions of another period', async () => {
    rows = [contribution(1, 10), { ...contribution(2, 20), period: '2026-07' }];

    const result = await service.listForPeriod('2026-08');

    expect(result.map((row) => row.accountId)).toEqual([10]);
  });

  it('should expose a hasReceipt flag rather than the bytes', async () => {
    rows = [contribution(1, 10)];

    const [view] = await service.listForPeriod('2026-08');

    expect(view).toEqual({
      id: 1,
      accountId: 10,
      paidAt: '2026-08-03T09:12:00.000Z',
      hasReceipt: true,
    });
    expect('receipt' in view).toBe(false);
  });

  it('should return the receipt bytes with their mime', async () => {
    rows = [contribution(1, 10)];

    const receipt = await service.receipt(1);

    expect(receipt?.mime).toBe('image/jpeg');
    expect(receipt?.buffer).toBeInstanceOf(Buffer);
  });

  it('should return null for a receipt that does not exist', async () => {
    rows = [];

    await expect(service.receipt(999)).resolves.toBeNull();
  });
});

// Период приходит query-параметром и валидируется глобальным ValidationPipe.
// Без этого запрос без ?period= уходил бы в TypeORM с undefined и падал
// пятисоткой вместо внятного 400.
describe('ListContributionsQuery', () => {
  async function errorsFor(period: unknown): Promise<string[]> {
    const query = plainToInstance(ListContributionsQuery, { period });
    const errors = await validate(query);
    return errors.flatMap((error) => Object.values(error.constraints ?? {}));
  }

  it('should accept a period in the YYYY-MM form', async () => {
    await expect(errorsFor('2026-08')).resolves.toEqual([]);
  });

  it('should reject a missing period', async () => {
    await expect(errorsFor(undefined)).resolves.not.toEqual([]);
  });

  it('should reject a malformed period', async () => {
    await expect(errorsFor('2026-13')).resolves.not.toEqual([]);
    await expect(errorsFor('август')).resolves.not.toEqual([]);
  });
});
