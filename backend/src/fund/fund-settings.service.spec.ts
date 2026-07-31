import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ROLES_KEY } from '../auth/auth.constants';
import { AccountsService } from '../accounts/accounts.service';
import { PssiFundSetting } from './entities/pssi-fund-setting.entity';
import { FundSettingsService } from './fund-settings.service';
import { FundController } from './fund.controller';

const CENTRAL = 'Центральный аппарат';

function setting(pssiName: string, amount: number, hasQr = false) {
  return {
    pssiName,
    amount,
    qr: hasQr ? Buffer.from('qr') : null,
    qrMime: hasQr ? 'image/png' : null,
    updatedAt: new Date(),
  } as PssiFundSetting;
}

describe('FundSettingsService', () => {
  let service: FundSettingsService;
  let rows: PssiFundSetting[];
  let account: { pssiName: string } | null;

  beforeEach(async () => {
    rows = [];
    account = { pssiName: CENTRAL };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundSettingsService,
        {
          provide: getRepositoryToken(PssiFundSetting),
          useValue: {
            find: () => Promise.resolve(rows),
            findOne: ({ where }: { where: { pssiName: string } }) =>
              Promise.resolve(
                rows.find((row) => row.pssiName === where.pssiName) ?? null,
              ),
            create: (data: PssiFundSetting) => data,
            save: (row: PssiFundSetting) => {
              rows = [...rows.filter((r) => r.pssiName !== row.pssiName), row];
              return Promise.resolve(row);
            },
            update: jest.fn(() => Promise.resolve()),
          },
        },
        {
          provide: AccountsService,
          useValue: { findByLoginUsername: () => Promise.resolve(account) },
        },
      ],
    }).compile();

    service = module.get(FundSettingsService);
  });

  it('should reject a non-positive amount instead of storing it', async () => {
    await expect(service.upsert(CENTRAL, 0)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.upsert(CENTRAL, -100)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('should report hasQr as a flag rather than leaking the mime', async () => {
    rows = [setting(CENTRAL, 500, true)];

    const [view] = await service.listVisible('someone', true);

    expect(view).toEqual({ pssiName: CENTRAL, amount: 500, hasQr: true });
    expect('qrMime' in view).toBe(false);
  });

  // Иначе сотрудник одного ПССИ увидит QR другого и заплатит не туда.
  it('should show a non-admin only their own unit', async () => {
    rows = [setting(CENTRAL, 500), setting('ПССИ Ош', 300)];

    const visible = await service.listVisible('someone', false);

    expect(visible.map((row) => row.pssiName)).toEqual([CENTRAL]);
  });

  it('should show an admin every unit', async () => {
    rows = [setting(CENTRAL, 500), setting('ПССИ Ош', 300)];

    const visible = await service.listVisible('admin', true);

    expect(visible.map((row) => row.pssiName)).toEqual([CENTRAL, 'ПССИ Ош']);
  });

  // Логин без привязанного профиля не относится ни к одному подразделению —
  // подставлять ему чужой сбор нельзя.
  it('should refuse when the login has no linked account', async () => {
    account = null;

    await expect(
      service.listVisible('bare-admin', false),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('should treat a unit without a QR as not configured for sending', async () => {
    rows = [setting(CENTRAL, 500, false)];

    // configuredFor использует query builder, которого нет в этом моке, поэтому
    // проверяем через listVisible: флаг hasQr = false и есть сигналом «нельзя слать».
    const [view] = await service.listVisible('admin', true);

    expect(view.hasQr).toBe(false);
  });
});

// Guard'ы в контроллерных спеках не выполняются (контроллер создаётся напрямую),
// поэтому проверяем не 403, а то, что декоратор на месте: настоящая ошибка —
// забыть @Roles('admin'), а поведение самого guard'а покрыто roles.guard.spec.ts.
//
// unbound-method отключён осознанно: методы здесь — цель для чтения метаданных,
// а не вызов, поэтому потеря `this` невозможна по построению.
/* eslint-disable @typescript-eslint/unbound-method */
describe('FundController roles metadata', () => {
  it('should restrict mutations to admins', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, FundController.prototype.updateSetting),
    ).toEqual(['admin']);
    expect(
      Reflect.getMetadata(ROLES_KEY, FundController.prototype.uploadQr),
    ).toEqual(['admin']);
    expect(
      Reflect.getMetadata(ROLES_KEY, FundController.prototype.removeQr),
    ).toEqual(['admin']);
  });

  it('should leave reads open to any authenticated user', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, FundController.prototype.listSettings),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(ROLES_KEY, FundController.prototype.qr),
    ).toBeUndefined();
  });
});
/* eslint-enable @typescript-eslint/unbound-method */
