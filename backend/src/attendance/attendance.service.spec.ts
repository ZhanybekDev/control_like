import {
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
  ConflictException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { Account } from '../accounts/entities/account.entity';
import { AttendanceConfig } from './attendance.config';
import { AccountsService } from '../accounts/accounts.service';
import { PhotoStorage } from './photo-storage';
import { RolesService } from '../roles/roles.service';
import { AttendanceService } from './attendance.service';
import { FLAG_EDITED, MIN_REPORT_LENGTH } from './attendance.constants';
import { Shift } from './entities/shift.entity';
import { ShiftScheduleService } from './shift-schedule.service';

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

// Настоящая сигнатура JPEG: `PhotoStorage` её проверяет, и подсунуть сюда
// произвольный буфер значило бы тестировать не то, что летит в проде.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);

// Роли, освобождённые от КПД. По умолчанию их нет: утренний вопрос уходит всем,
// как и до появления признака.
const rolesService = { roleCodesWithoutKpd: jest.fn() };

describe('AttendanceService', () => {
  let service: AttendanceService;
  let accountsService: { findByLoginUsername: jest.Mock };
  let photos: {
    stage: jest.Mock;
    commit: jest.Mock;
    discard: jest.Mock;
    deleteByRelativePath: jest.Mock;
  };
  let shifts: {
    save: jest.Mock;
    delete: jest.Mock;
    update: jest.Mock;
    findOne: jest.Mock;
    findOneBy: jest.Mock;
    findOneByOrFail: jest.Mock;
    find: jest.Mock;
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let accounts: { findOne: jest.Mock; createQueryBuilder: jest.Mock };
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
    rolesService.roleCodesWithoutKpd.mockReset();
    rolesService.roleCodesWithoutKpd.mockResolvedValue([]);
    qb = makeQueryBuilder();
    shifts = {
      save: jest.fn((row: Shift) => Promise.resolve(row)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      findOne: jest.fn(),
      findOneBy: jest.fn().mockResolvedValue(null),
      findOneByOrFail: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      createQueryBuilder: jest.fn(() => qb),
    };
    accounts = { findOne: jest.fn(), createQueryBuilder: jest.fn(() => qb) };
    accountsService = { findByLoginUsername: jest.fn() };
    photos = {
      stage: jest.fn().mockResolvedValue({
        relativePath: '2026/08/27/a.jpg',
        tempPath: '/tmp/a',
      }),
      commit: jest.fn().mockResolvedValue(undefined),
      discard: jest.fn().mockResolvedValue(undefined),
      deleteByRelativePath: jest.fn().mockResolvedValue(undefined),
    };

    const module = await Test.createTestingModule({
      providers: [
        AttendanceService,
        { provide: getRepositoryToken(Shift), useValue: shifts },
        { provide: getRepositoryToken(Account), useValue: accounts },
        { provide: ShiftScheduleService, useValue: schedules },
        { provide: AccountsService, useValue: accountsService },
        { provide: PhotoStorage, useValue: photos },
        // Освобождённых от КПД ролей по умолчанию нет — поведение как раньше.
        { provide: RolesService, useValue: rolesService },
        {
          provide: AttendanceConfig,
          useValue: {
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

  describe('правка смены администратором', () => {
    /**
     * Администратор правит ТЕКСТ, а не разметку. Не переставить формат значило
     * бы оставить строку, которая врёт о себе: колонка говорит «документ», а
     * внутри обычный текст, и следующий потребитель, который поверит формату,
     * сломается без единой подсказки.
     */
    it('возвращает формат к текстовому', async () => {
      shifts.findOne.mockResolvedValue({
        id: 5,
        accountId: 7,
        workDate: '2026-08-26',
        checkinAt: new Date('2026-08-26T03:00:00Z'),
        checkoutAt: new Date('2026-08-26T12:00:00Z'),
        report: '{"type":"doc","content":[]}',
        reportFormat: 'doc',
        flags: [],
      });

      const saved = await service.updateShift(5, {
        checkinAt: new Date('2026-08-26T03:00:00Z'),
        checkoutAt: new Date('2026-08-26T12:00:00Z'),
        report: 'Переписал руками достаточно длинный отчёт про тот день',
      });

      expect(saved.reportFormat).toBe('text');
      expect(saved.report).toContain('Переписал руками');
      // Строка описывает саму себя: формат и содержимое согласованы, и
      // следующий потребитель не наткнётся на «документ», внутри которого текст.
      expect(() => {
        JSON.parse(saved.report ?? '');
      }).toThrow();
    });
  });

  describe('saveOwnReport — свой КПД за завершённый день', () => {
    const REPORT = 'Разобрал заявки по контрактам и созвонился с ПССИ Ош';

    it('переписывает отчёт закрытого дня', async () => {
      shifts.findOneBy.mockResolvedValue({
        id: 1,
        checkoutAt: new Date('2026-08-26T12:00:00Z'),
        report: 'старый',
        flags: [],
      });

      const saved = await service.saveOwnReport({
        account,
        day: '2026-08-26',
        report: REPORT,
      });

      expect(saved.report).toBe(REPORT);
      // Флаг «правил администратор» на самого автора вешать нельзя.
      expect(saved.flags).not.toContain(FLAG_EDITED);
    });

    it('дописывает КПД к смене, закрытой автозакрытием', async () => {
      shifts.findOneBy.mockResolvedValue({
        id: 2,
        checkoutAt: new Date('2026-08-26T18:00:00Z'),
        report: null,
        flags: [],
      });

      const saved = await service.saveOwnReport({
        account,
        day: '2026-08-26',
        report: REPORT,
      });

      expect(saved.report).toBe(REPORT);
    });

    it('за день без смены писать нечего', async () => {
      shifts.findOneBy.mockResolvedValue(null);

      await expect(
        service.saveOwnReport({ account, day: '2026-08-20', report: REPORT }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    // Человек просил сохранить текст, а не закончить рабочий день. Закрыть смену
    // за него — принять решение, о котором не просили.
    it('незавершённый день не закрывается молча', async () => {
      shifts.findOneBy.mockResolvedValue({
        id: 3,
        checkoutAt: null,
        report: null,
        flags: [],
      });

      await expect(
        service.saveOwnReport({ account, day: '2026-08-27', report: REPORT }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(shifts.save).not.toHaveBeenCalled();
    });

    it('слишком короткий отчёт отбивается до похода в базу', async () => {
      await expect(
        service.saveOwnReport({ account, day: '2026-08-26', report: 'ок' }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(shifts.findOneBy).not.toHaveBeenCalled();
    });
  });

  describe('openShift', () => {
    const input = { account, photo: JPEG, ip: '203.0.113.10' };
    const NOON = new Date('2026-08-17T02:30:00Z');

    // Откомандированный работает по графику принимающего района: он там
    // физически, и опоздание ему считают по тамошнему началу дня.
    it('берёт график подразделения, куда сотрудник откомандирован', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 51 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 51 });

      await service.openShift(
        {
          ...input,
          account: {
            ...account,
            secondedTo: 'ПССИ Нарын',
            secondedFrom: '2026-08-01',
            secondedUntil: '2026-08-31',
          },
        },
        NOON,
      );

      expect(schedules.effectiveFor).toHaveBeenCalledWith('ПССИ Нарын');
    });

    // Срок вышел — человек уже дома, и график снова его собственный. Никакого
    // ночного сценария для этого не нужно.
    it('после срока командировки возвращает график родного подразделения', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 52 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 52 });

      await service.openShift(
        {
          ...input,
          account: {
            ...account,
            secondedTo: 'ПССИ Нарын',
            secondedFrom: '2026-07-01',
            secondedUntil: '2026-07-31',
          },
        },
        NOON,
      );

      expect(schedules.effectiveFor).toHaveBeenCalledWith('ПССИ Ош');
    });

    // Строка уже зафиксирована, а второй попытки у сотрудника нет: повторную
    // отметку отобьёт one_shift_per_day. Ответить ошибкой значило бы сказать
    // «не получилось» про уже отмеченный день.
    it('оставляет день отмеченным, если кадр не сохранился', async () => {
      photos.commit.mockRejectedValue(new Error('диск отвалился'));
      const created = { id: 42, checkinPhoto: '2026/08/27/a.jpg' } as Shift;
      qb.execute.mockResolvedValue({ raw: [{ id: 42 }] });
      shifts.findOneByOrFail.mockResolvedValue(created);

      const outcome = await service.openShift({ ...input, photo: JPEG });

      expect(outcome.kind).toBe('opened');
      // Ссылка на файл, которого нет, хуже отсутствия ссылки: панель показала
      // бы битый кадр вместо честной заглушки.
      expect(shifts.update).toHaveBeenCalledWith(
        { id: 42 },
        { checkinPhoto: null },
      );
      expect(created.checkinPhoto).toBeNull();
      // Ради отсутствия таких сирот и заведён порядок stage → commit: файл,
      // который не переехал, остался бы на диске навсегда.
      expect(photos.discard).toHaveBeenCalled();
    });

    // Вторая неудача ввода-вывода подряд: снять ссылку на кадр тоже не вышло.
    // Отметку это не отменяет — день уже отмечен, и говорить сотруднику
    // «не получилось» было бы неправдой.
    it('оставляет день отмеченным, даже если и ссылку снять не удалось', async () => {
      photos.commit.mockRejectedValue(new Error('диск отвалился'));
      shifts.update.mockRejectedValue(new Error('база отвалилась'));
      qb.execute.mockResolvedValue({ raw: [{ id: 43 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 43 });

      const outcome = await service.openShift({ ...input, photo: JPEG });

      expect(outcome.kind).toBe('opened');
    });

    it('создаёт смену и проставляет день прихода в зоне приложения', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 42 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 42 });

      const outcome = await service.openShift(input, NOON);

      expect(outcome).toEqual({ kind: 'opened', shift: { id: 42 } });
      const values = (qb.values.mock.calls as [{ workDate: string }][])[0][0];
      expect(values.workDate).toBe('2026-08-17');
    });

    // Бот в выходные не зовёт отмечаться, но вышедший на работу отмечается как
    // обычно, и день ему засчитывается. Тишина напоминаний и запрет отметки —
    // разные вещи, и путать их нельзя.
    it('отмечает день и в субботу — выходной ничего не запрещает', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 55 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 55 });
      // 22 августа 2026 — суббота.
      const saturday = new Date('2026-08-22T04:00:00Z');

      const outcome = await service.openShift(input, saturday);

      expect(outcome).toEqual({ kind: 'opened', shift: { id: 55 } });
      const values = (qb.values.mock.calls as [{ workDate: string }][])[0][0];
      expect(values.workDate).toBe('2026-08-22');
    });

    // Два часа на одну строку разошлись бы в полночь: `checkinAt` из дефолта БД
    // и `workDate` из приложения дали бы смену, чей день не совпадает с приходом.
    it('вставляет checkinAt тем же моментом, из которого считает workDate', async () => {
      qb.execute.mockResolvedValue({ raw: [{ id: 7 }] });
      shifts.findOneByOrFail.mockResolvedValue({ id: 7 });
      // 18:10 UTC = 00:10 следующего дня в Бишкеке.
      const nearMidnight = new Date('2026-08-17T18:10:00Z');

      await service.openShift(input, nearMidnight);

      const values = (
        qb.values.mock.calls as [{ workDate: string; checkinAt: Date }][]
      )[0][0];
      expect(values.workDate).toBe('2026-08-18');
      expect(values.checkinAt).toBe(nearMidnight);
    });

    // ON CONFLICT DO NOTHING не говорит, какой индекс сработал, поэтому причина
    // выясняется чтением: три отказа вместо одного «смена уже открыта».
    it('двойной тап — смена уже открыта', async () => {
      qb.execute.mockResolvedValue({ raw: [] });
      shifts.findOneBy.mockResolvedValue({ id: 5, checkoutAt: null });

      const outcome = await service.openShift(input, NOON);

      expect(outcome.kind).toBe('already-open');
    });

    it('закрытая смена за сегодня — день уже отмечен', async () => {
      qb.execute.mockResolvedValue({ raw: [] });
      shifts.findOneBy.mockResolvedValue({
        id: 5,
        checkoutAt: new Date('2026-08-17T12:00:00Z'),
      });

      const outcome = await service.openShift(input, NOON);

      expect(outcome.kind).toBe('day-marked');
    });

    it('незакрытая смена за прошлый день называется отдельно', async () => {
      qb.execute.mockResolvedValue({ raw: [] });
      shifts.findOneBy.mockResolvedValue(null);
      // Открытую смену сервис ищет через findOne, а не через queryBuilder.
      shifts.findOne.mockResolvedValue({ id: 3, workDate: '2026-08-16' });

      const outcome = await service.openShift(input, NOON);

      expect(outcome).toMatchObject({
        kind: 'unfinished-earlier',
        shift: { workDate: '2026-08-16' },
      });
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
  });

  describe('updateShift', () => {
    const edit = {
      checkinAt: new Date('2026-08-20T04:00:00Z'),
      checkoutAt: null,
      report: null,
    };

    // Без переноса дня правка админом рассыпает главный инвариант: «Активность»
    // покажет смену по новой дате (она считает день из checkinAt), а workDate
    // останется на старой — и сотрудник отметит тот же день второй раз, потому
    // что уникальный индекс сравнивает именно workDate.
    it('should_move_the_work_date_together_with_the_check_in_time', async () => {
      shifts.findOne.mockResolvedValue({
        id: 5,
        workDate: '2026-08-17',
        flags: [],
      });

      await service.updateShift(5, edit);

      expect(shifts.save).toHaveBeenCalledWith(
        expect.objectContaining({ workDate: '2026-08-20' }),
      );
    });

    it('should_explain_a_move_onto_a_day_that_is_already_taken', async () => {
      shifts.findOne.mockResolvedValue({
        id: 5,
        workDate: '2026-08-17',
        flags: [],
      });
      shifts.save.mockRejectedValue(
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );

      await expect(service.updateShift(5, edit)).rejects.toThrow(
        /уже есть смена за 2026-08-20/,
      );
    });
  });

  describe('dayState', () => {
    const NOON = new Date('2026-08-17T06:00:00Z');

    it('без смен предлагает отметиться', async () => {
      shifts.findOne.mockResolvedValue(null);
      qb.getOne.mockResolvedValue(null);
      shifts.findOneBy.mockResolvedValue(null);

      await expect(service.dayState(1, NOON)).resolves.toEqual({
        screen: 'checkin',
        shift: null,
      });
    });

    it('открытая смена важнее всего остального', async () => {
      shifts.findOne.mockResolvedValue({ id: 1, checkoutAt: null });

      const state = await service.dayState(1, NOON);

      expect(state.screen).toBe('open');
    });

    // Автозакрытие ставит checkoutAt, но отчёт оставляет пустым, и бот наутро
    // просит КПД. Сайт обязан показать то же самое, а не «день отмечен».
    it('автозакрытая смена без отчёта ждёт КПД', async () => {
      shifts.findOne.mockResolvedValue(null);
      qb.getOne.mockResolvedValue({ id: 2, report: null });

      const state = await service.dayState(1, NOON);

      expect(state.screen).toBe('awaiting_report');
    });

    it('закрытая смена за сегодня — день отмечен', async () => {
      shifts.findOne.mockResolvedValue(null);
      qb.getOne.mockResolvedValue(null);
      shifts.findOneBy.mockResolvedValue({ id: 3, report: 'сделал дела' });

      const state = await service.dayState(1, NOON);

      expect(state.screen).toBe('done');
      expect(shifts.findOneBy).toHaveBeenCalledWith({
        accountId: 1,
        workDate: '2026-08-17',
      });
    });
  });

  describe('resolveAccountByLogin', () => {
    it('находит активного сотрудника по логину сайта', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(account);

      await expect(service.resolveAccountByLogin('ivan')).resolves.toBe(
        account,
      );
    });

    it('логин без аккаунта отмечаться не может', async () => {
      accountsService.findByLoginUsername.mockResolvedValue(null);

      await expect(service.resolveAccountByLogin('admin')).rejects.toThrow(
        /нет в списке сотрудников/,
      );
    });

    // isActive = false меняет только флаг аккаунта и НЕ отключает логин: без
    // этой проверки уволенный сотрудник, которому закрыли отметку в Telegram,
    // отмечался бы через сайт.
    it('неактивный сотрудник получает тот же отказ, что и в Telegram', async () => {
      accountsService.findByLoginUsername.mockResolvedValue({
        ...account,
        isActive: false,
      });

      await expect(service.resolveAccountByLogin('ivan')).rejects.toThrow(
        /отключён/,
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

    // Смена откомандированного закрывается по сроку принимающего района: он там
    // работает, и «десять часов» ему считает тамошний график.
    it('сравнивает подразделение с учётом командировки, а не колонку напрямую', async () => {
      schedules.findAll.mockResolvedValue([
        { subdivision: 'ПССИ Ош', autoCloseHours: 10 },
      ]);
      qb.getRawMany.mockResolvedValue([]);

      await service.autoCloseStale();

      const [conditions, parameters] = qb.andWhere.mock.calls[0] as [
        string,
        Record<string, unknown>,
      ];
      expect(conditions).toContain('"secondedTo"');
      expect(conditions).not.toContain('account."pssiName" = :name0');
      // Дата, на которую считается командировка, уходит параметром — без неё
      // выражение не собралось бы.
      expect(parameters.onDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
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
      });

      await service.deleteShift(5);

      expect(shifts.delete).toHaveBeenCalledWith({ id: 5 });
    });

    it('несуществующая смена — 404, а не тихий успех', async () => {
      shifts.findOne.mockResolvedValue(null);

      await expect(service.deleteShift(404)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(shifts.delete).not.toHaveBeenCalled();
    });
  });

  // Ради этого признак и заводился: спрашивать отчёт у того, кто его не сдаёт,
  // — способ приучить человека отмахиваться от бота.
  describe('accountsAwaitingReport — роли без КПД', () => {
    it('не добавляет лишнего условия, когда освобождённых ролей нет', async () => {
      qb.getMany.mockResolvedValue([]);

      await service.accountsAwaitingReport(new Date('2026-09-05T06:00:00Z'));

      const conditions = (qb.andWhere.mock.calls as unknown[][]).map((call) =>
        String(call[0]),
      );
      expect(conditions.some((sql) => sql.includes('"user"'))).toBe(false);
    });

    it('исключает людей, чья роль КПД не сдаёт', async () => {
      rolesService.roleCodesWithoutKpd.mockResolvedValue(['voditel']);
      qb.getMany.mockResolvedValue([]);

      await service.accountsAwaitingReport(new Date('2026-09-05T06:00:00Z'));

      const exclusion = (qb.andWhere.mock.calls as unknown[][])
        .map((call) => String(call[0]))
        .find((sql) => sql.includes('"user"'));
      expect(exclusion).toBeDefined();
      expect(exclusion).toContain('NOT EXISTS');
      // Роль лежит на логине, а логин выводится из Telegram-хэндла, иначе из
      // Instagram — та же формула, что и при заведении логина.
      expect(exclusion).toContain('telegramUsername');
    });
  });
});
