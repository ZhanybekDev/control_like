import { BadRequestException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PERMISSIONS_KEY } from '../auth/auth.constants';
import { FundSetting, FUND_SETTING_ID } from './entities/fund-setting.entity';
import { FundSettingsService } from './fund-settings.service';
import { FundController } from './fund.controller';

function setting(amount: number, hasQr = false): FundSetting {
  return {
    id: FUND_SETTING_ID,
    amount,
    qr: hasQr ? Buffer.from('qr') : null,
    qrMime: hasQr ? 'image/png' : null,
    updatedAt: new Date(),
  };
}

describe('FundSettingsService', () => {
  let service: FundSettingsService;
  let row: FundSetting | null;

  beforeEach(async () => {
    row = null;

    const queryBuilder = {
      addSelect: () => queryBuilder,
      where: () => queryBuilder,
      getOne: () => Promise.resolve(row),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundSettingsService,
        {
          provide: getRepositoryToken(FundSetting),
          useValue: {
            findOne: () => Promise.resolve(row),
            create: (data: FundSetting) => data,
            save: (saved: FundSetting) => {
              row = saved;
              return Promise.resolve(saved);
            },
            // affected отражает, нашлась ли строка настроек, — сервис на него
            // опирается, чтобы не подтверждать несостоявшуюся запись.
            update: jest.fn(() => Promise.resolve({ affected: row ? 1 : 0 })),
            createQueryBuilder: () => queryBuilder,
          },
        },
      ],
    }).compile();

    service = module.get(FundSettingsService);
  });

  it('should report no settings until an amount is set', async () => {
    await expect(service.get()).resolves.toBeNull();
  });

  it('should reject a non-positive amount instead of storing it', async () => {
    await expect(service.setAmount(0)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.setAmount(-100)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('should store a single global amount', async () => {
    const view = await service.setAmount(500);

    expect(view).toEqual({ amount: 500, hasQr: false });
    expect(row?.id).toBe(FUND_SETTING_ID);
  });

  it('should expose hasQr as a flag rather than leaking the mime', async () => {
    row = setting(500, true);

    const view = await service.get();

    expect(view).toEqual({ amount: 500, hasQr: true });
    expect(view && 'qrMime' in view).toBe(false);
  });

  // Сбор считается настроенным только когда есть и сумма, и QR: иначе рассылать
  // нечего, и подставлять умолчания нельзя.
  it('should treat a missing QR as not configured', async () => {
    row = setting(500, false);

    await expect(service.configured()).resolves.toBeNull();
  });

  // Тихий no-op здесь опаснее ошибки: вызывающий получил бы подтверждение
  // загрузки, а рассылка молчала бы до конца месяца.
  it('should refuse a QR while the amount is not set', async () => {
    await expect(
      service.setQr(Buffer.from('qr'), 'image/png'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should accept a QR once the amount exists', async () => {
    row = setting(500);

    await expect(
      service.setQr(Buffer.from('qr'), 'image/png'),
    ).resolves.toBeUndefined();
  });

  it('should return amount and QR bytes once both are set', async () => {
    row = setting(500, true);

    const fund = await service.configured();

    expect(fund?.amount).toBe(500);
    expect(fund?.qrMime).toBe('image/png');
    expect(fund?.qr).toBeInstanceOf(Buffer);
  });
});

// Guard'ы в контроллерных спеках не выполняются (контроллер создаётся напрямую),
// поэтому проверяем не 403, а то, что декоратор на месте: настоящая ошибка —
// забыть @RequirePermission, а поведение guard'а покрыто permissions.guard.spec.ts.
describe('FundController permissions metadata', () => {
  // Чтение закрыто на классе и покрывает все методы разом; всё, что меняет
  // деньги или QR, объявляет своё право и перекрывает классовое.
  it('should_gate_the_whole_controller_behind_fund_view', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, FundController)).toEqual([
      'fund.view',
    ]);
  });

  it('should_gate_every_mutating_route_behind_fund_manage', () => {
    for (const method of ['notify', 'updateSettings', 'uploadQr', 'removeQr']) {
      const handler = (FundController.prototype as Record<string, unknown>)[
        method
      ];
      expect(Reflect.getMetadata(PERMISSIONS_KEY, handler as object)).toEqual([
        'fund.manage',
      ]);
    }
  });
});
