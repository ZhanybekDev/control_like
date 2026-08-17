import {
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { Account } from '../accounts/entities/account.entity';
import { AttendanceConfig } from './attendance.config';
import { AttendanceService } from './attendance.service';
import { MIN_REPORT_LENGTH } from './attendance.constants';
import { Shift } from './entities/shift.entity';
import { PhotoError, PhotoStorage } from './photo-storage';
import { ShiftScheduleService } from './shift-schedule.service';

const OFFICE_LAT = 42.876284;
const OFFICE_LON = 74.588332;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

type QueryBuilderMock = {
  insert: jest.Mock;
  into: jest.Mock;
  values: jest.Mock;
  orIgnore: jest.Mock;
  update: jest.Mock;
  set: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  returning: jest.Mock;
  setParameter: jest.Mock;
  execute: jest.Mock;
  getOne: jest.Mock;
  getMany: jest.Mock;
  getRawMany: jest.Mock;
  select: jest.Mock;
  innerJoin: jest.Mock;
  distinct: jest.Mock;
};

function makeQueryBuilder(): QueryBuilderMock {
  const qb: Partial<QueryBuilderMock> = {};
  const chain = (name: keyof QueryBuilderMock) => {
    qb[name] = jest.fn(() => qb) as never;
  };
  (
    [
      'insert',
      'into',
      'values',
      'orIgnore',
      'update',
      'set',
      'where',
      'andWhere',
      'orderBy',
      'returning',
      'setParameter',
      'select',
      'innerJoin',
      'distinct',
    ] as const
  ).forEach(chain);
  qb.execute = jest.fn();
  qb.getOne = jest.fn();
  qb.getMany = jest.fn();
  qb.getRawMany = jest.fn().mockResolvedValue([]);
  return qb as QueryBuilderMock;
}

describe('AttendanceService', () => {
  let service: AttendanceService;
  let shifts: {
    save: jest.Mock;
    delete: jest.Mock;
    findOne: jest.Mock;
    findOneByOrFail: jest.Mock;
    find: jest.Mock;
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let accounts: { findOne: jest.Mock; createQueryBuilder: jest.Mock };
  let photos: {
    stage: jest.Mock;
    commit: jest.Mock;
    discard: jest.Mock;
    deleteByRelativePath: jest.Mock;
  };
  let qb: QueryBuilderMock;

  const account = {
    id: 7,
    isActive: true,
    telegramChatId: '555',
    pssiName: 'ПССИ Ош',
  } as Account;

  // График подразделения: сервис берёт правила по нему, а не из глобального конфига.
  const schedules = {
    effectiveFor: jest.fn().mockResolvedValue({
      subdivision: 'ПССИ Ош',
      workdayStart: '09:00',
      workdayEnd: '18:30',
      autoCloseHours: 14,
      configured: true,
    }),
    findAll: jest.fn().mockResolvedValue([]),
  };

  beforeEach(async () => {
    qb = makeQueryBuilder();
    shifts = {
      save: jest.fn((row: Shift) => Promise.resolve(row)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      findOne: jest.fn(),
      findOneByOrFail: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      createQueryBuilder: jest.fn(() => qb),
    };
    accounts = { findOne: jest.fn(), createQueryBuilder: jest.fn(() => qb) };
    photos = {
      deleteByRelativePath: jest.fn(),
      stage: jest.fn().mockResolvedValue({
        relativePath: '2026/08/17/a.jpg',
        tempPath: '/tmp/a',
      }),
      commit: jest.fn(),
      discard: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        AttendanceService,
        { provide: getRepositoryToken(Shift), useValue: shifts },
        { provide: getRepositoryToken(Account), useValue: accounts },
        { provide: PhotoStorage, useValue: photos },
        { provide: ShiftScheduleService, useValue: schedules },
        {
          provide: AttendanceConfig,
          useValue: {
            officeLat: OFFICE_LAT,
            officeLon: OFFICE_LON,
            officeRadiusM: 200,
            officeIp: '203.0.113.10',
            workdayStart: '09:00',
            autoCloseHours: 14,
          },
        },
      ],
    }).compile();

    service = module.get(AttendanceService);
  });

  describe('resolveAccount', () => {
    it('находит аккаунт, когда chat id в базе строкой, а из подписи пришло числом', async () => {
      // telegramChatId — bigint, то есть строка в TypeORM. Без String() поиск не
      // совпал бы никогда, и каждый сотрудник получал бы «нажмите /start».
      accounts.findOne.mockResolvedValue(account);

      await expect(service.resolveAccount(555)).resolves.toBe(account);
      expect(accounts.findOne).toHaveBeenCalledWith({
        where: { telegramChatId: '555' },
      });
    });

    it('без связи с аккаунтом объясняет, что нажать', async () => {
      accounts.findOne.mockResolvedValue(null);

      await expect(service.resolveAccount(1)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.resolveAccount(1)).rejects.toThrow(/\/start/);
    });

    it('отключённый сотрудник получает отдельный текст', async () => {
      accounts.findOne.mockResolvedValue({ ...account, isActive: false });

      await expect(service.resolveAccount(555)).rejects.toThrow(/отключён/);
    });
  });

  describe('openShift', () => {
    const input = { account, photo: JPEG, ip: '203.0.113.10' };

    it('создаёт смену и переносит кадр на постоянное место', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 42 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 42 });

      const shift = await service.openShift(
        input,
        new Date('2026-08-17T02:30:00Z'),
      );

      expect(shift).toEqual({ id: 42 });
      expect(photos.commit).toHaveBeenCalledTimes(1);
      expect(photos.discard).not.toHaveBeenCalled();
    });

    it('при уже открытой смене возвращает null и удаляет кадр', async () => {
      // Пустой RETURNING — это ON CONFLICT DO NOTHING: кто-то успел раньше.
      qb.execute.mockResolvedValue({ raw: [] });

      const shift = await service.openShift(
        input,
        new Date('2026-08-17T02:30:00Z'),
      );

      expect(shift).toBeNull();
      expect(photos.discard).toHaveBeenCalledTimes(1);
      expect(photos.commit).not.toHaveBeenCalled();
    });

    it('считает флаги и передаёт их в insert', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 1 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 1 });

      // 05:00 UTC = 11:00 в Бишкеке — опоздание. Геопозиция не собирается, поэтому
      // гео-флагов быть не может вовсе.
      await service.openShift(input, new Date('2026-08-17T05:00:00Z'));

      const calls = qb.values.mock.calls as [{ flags: string[] }][];
      expect(calls[0][0].flags).toEqual(['late']);
    });

    it('негодный кадр не доходит до базы', async () => {
      photos.stage.mockRejectedValue(new PhotoError('Кадр не является JPEG'));

      await expect(service.openShift(input)).rejects.toThrow(/Кадр не принят/);
      expect(qb.execute).not.toHaveBeenCalled();
    });

    it('недоступное хранилище — это 503, а не ошибка сотрудника', async () => {
      photos.stage.mockRejectedValue(new Error('ENOENT'));

      await expect(service.openShift(input)).rejects.toThrow(
        /Хранилище кадров недоступно/,
      );
    });
  });

  describe('closeShift', () => {
    const base = { account, lat: null, lon: null, ip: null };

    it.each([['коротко'], ['   '], ['я'.repeat(MIN_REPORT_LENGTH - 1)]])(
      'отвергает короткий отчёт: %s',
      async (report) => {
        await expect(
          service.closeShift({ ...base, report }),
        ).rejects.toBeInstanceOf(UnprocessableEntityException);
        expect(qb.execute).not.toHaveBeenCalled();
      },
    );

    it('принимает отчёт ровно минимальной длины', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 3 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 3 });

      await expect(
        service.closeShift({ ...base, report: 'я'.repeat(MIN_REPORT_LENGTH) }),
      ).resolves.toEqual({ id: 3 });
    });

    it('обрезает пробелы перед проверкой длины', async () => {
      await expect(
        service.closeShift({
          ...base,
          report: `   ${'я'.repeat(MIN_REPORT_LENGTH - 1)}   `,
        }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('без открытой смены возвращает null', async () => {
      qb.execute.mockResolvedValue({ raw: [] });

      await expect(
        service.closeShift({ ...base, report: 'я'.repeat(MIN_REPORT_LENGTH) }),
      ).resolves.toBeNull();
    });
  });

  describe('appendReport', () => {
    it('дописывает отчёт', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 9 }] });
      shifts.findOneByOrFail.mockResolvedValue({
        id: 9,
        report: 'текст',
      });

      await expect(service.appendReport(9, 'текст')).resolves.toEqual({
        id: 9,
        report: 'текст',
      });
    });

    it('второе сообщение подряд ничего не перезаписывает', async () => {
      qb.execute.mockResolvedValue({ raw: [] });

      await expect(service.appendReport(9, 'ещё')).resolves.toBeNull();
    });
  });

  describe('autoCloseStale', () => {
    it('нет просроченных смен — обновление даже не запускается', async () => {
      qb.getRawMany.mockResolvedValue([]);

      await expect(service.autoCloseStale()).resolves.toEqual([]);
      expect(qb.execute).not.toHaveBeenCalled();
    });

    it('отдаёт закрытые смены', async () => {
      qb.getRawMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);
      qb.execute.mockResolvedValue({ raw: [{ id: 1 }, { id: 2 }] });
      shifts.find.mockResolvedValue([{ id: 1 }, { id: 2 }] as Shift[]);

      await expect(service.autoCloseStale()).resolves.toHaveLength(2);
    });

    it('срок берётся из графика подразделения, а не один на всех', async () => {
      schedules.findAll.mockResolvedValue([
        { subdivision: 'ПССИ Ош', autoCloseHours: 10 },
        { subdivision: 'ПССИ Нарын', autoCloseHours: 20 },
      ]);
      qb.getRawMany.mockResolvedValue([]);

      await service.autoCloseStale();

      const andWhereCalls = qb.andWhere.mock.calls as [string, unknown][];
      const conditions = andWhereCalls[0][0];
      expect(conditions).toContain('name0');
      expect(conditions).toContain('name1');
      expect(conditions).toContain('fallbackThreshold');
    });
  });

  describe('findAccountByTelegramId', () => {
    it('ищет только активных и по строковому chat id', async () => {
      accounts.findOne.mockResolvedValue(account);

      await service.findAccountByTelegramId(555);

      expect(accounts.findOne).toHaveBeenCalledWith({
        where: { telegramChatId: '555', isActive: true },
      });
    });
  });

  describe('updateShift', () => {
    const existing = (): Shift =>
      ({
        id: 5,
        checkinAt: new Date('2026-08-17T03:00:00Z'),
        checkoutAt: new Date('2026-08-17T12:00:00Z'),
        report: 'я'.repeat(MIN_REPORT_LENGTH),
        flags: ['late'],
        checkinPhoto: '2026/08/17/a.jpg',
      }) as Shift;

    const edit = {
      checkinAt: new Date('2026-08-17T04:00:00Z'),
      checkoutAt: new Date('2026-08-17T13:00:00Z'),
      report: 'Исправленный отчёт достаточной длины для проверки.',
    };

    it('помечает смену флагом «правил администратор»', async () => {
      // Исправленная смена не должна выглядеть как записанная сотрудником: по этим
      // часам считают работу.
      shifts.findOne.mockResolvedValue(existing());

      const saved = await service.updateShift(5, edit);

      expect(saved.flags).toEqual(['late', 'edited']);
      expect(saved.report).toBe(edit.report);
    });

    it('повторная правка не дублирует флаг', async () => {
      shifts.findOne.mockResolvedValue({
        ...existing(),
        flags: ['late', 'edited'],
      });

      const saved = await service.updateShift(5, edit);

      expect(saved.flags).toEqual(['late', 'edited']);
    });

    it('несуществующая смена — 404', async () => {
      shifts.findOne.mockResolvedValue(null);

      await expect(service.updateShift(404, edit)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('уход раньше прихода отвергает', async () => {
      shifts.findOne.mockResolvedValue(existing());

      await expect(
        service.updateShift(5, {
          ...edit,
          checkoutAt: new Date('2026-08-17T02:00:00Z'),
        }),
      ).rejects.toThrow(/позже прихода/);
    });

    it('время в будущем отвергает', async () => {
      shifts.findOne.mockResolvedValue(existing());
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await expect(
        service.updateShift(5, {
          ...edit,
          checkinAt: tomorrow,
          checkoutAt: null,
        }),
      ).rejects.toThrow(/в будущем/);
    });

    it('короткий отчёт отвергает тем же правилом, что и у сотрудника', async () => {
      shifts.findOne.mockResolvedValue(existing());

      await expect(
        service.updateShift(5, { ...edit, report: 'коротко' }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('можно снова открыть смену, если ночной сценарий закрыл её ошибочно', async () => {
      shifts.findOne.mockResolvedValue(existing());

      const saved = await service.updateShift(5, {
        ...edit,
        checkoutAt: null,
        report: null,
      });

      expect(saved.checkoutAt).toBeNull();
      expect(saved.report).toBeNull();
    });
  });

  describe('deleteShift', () => {
    it('удаляет смену и её кадр', async () => {
      // Файл без строки никому не нужен, а фотографии людей не должны лежать просто так.
      shifts.findOne.mockResolvedValue({
        id: 5,
        checkinPhoto: '2026/08/17/a.jpg',
      });

      await service.deleteShift(5);

      expect(shifts.delete).toHaveBeenCalledWith({ id: 5 });
      expect(photos.deleteByRelativePath).toHaveBeenCalledWith(
        '2026/08/17/a.jpg',
      );
    });

    it('несуществующая смена — 404, а не тихий успех', async () => {
      shifts.findOne.mockResolvedValue(null);

      await expect(service.deleteShift(404)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(shifts.delete).not.toHaveBeenCalled();
    });
  });
});
