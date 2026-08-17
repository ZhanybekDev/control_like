import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { AttendanceConfig } from './attendance.config';
import { ShiftSchedule } from './entities/shift-schedule.entity';
import {
  ShiftScheduleService,
  type ScheduleInput,
} from './shift-schedule.service';

const valid: ScheduleInput = {
  workdayStart: '09:00',
  workdayEnd: '18:30',
  autoCloseHours: 14,
};

describe('ShiftScheduleService', () => {
  let service: ShiftScheduleService;
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((data: Partial<ShiftSchedule>) => data as ShiftSchedule),
      save: jest.fn((row: ShiftSchedule) => Promise.resolve(row)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    const module = await Test.createTestingModule({
      providers: [
        ShiftScheduleService,
        { provide: getRepositoryToken(ShiftSchedule), useValue: repo },
        {
          provide: AttendanceConfig,
          useValue: {
            workdayStart: '08:00',
            defaultWorkdayEnd: '17:00',
            autoCloseHours: 12,
          },
        },
      ],
    }).compile();

    service = module.get(ShiftScheduleService);
  });

  describe('effectiveFor', () => {
    it('отдаёт правила подразделения, когда график задан', async () => {
      repo.findOne.mockResolvedValue({
        subdivision: 'ПССИ Ош',
        workdayStart: '10:00',
        workdayEnd: '19:00',
        autoCloseHours: 10,
      });

      await expect(service.effectiveFor('ПССИ Ош')).resolves.toMatchObject({
        workdayStart: '10:00',
        workdayEnd: '19:00',
        autoCloseHours: 10,
        configured: true,
      });
    });

    it('без своей строки работают общие значения и это помечено', async () => {
      // configured: false нужен интерфейсу, чтобы честно сказать «по умолчанию», а не
      // выдавать общие значения за настройку подразделения.
      await expect(service.effectiveFor('ПССИ Нарын')).resolves.toMatchObject({
        workdayStart: '08:00',
        workdayEnd: '17:00',
        autoCloseHours: 12,
        configured: false,
      });
    });

    it('сотрудник без подразделения тоже получает общие значения, а не падение', async () => {
      await expect(service.effectiveFor(null)).resolves.toMatchObject({
        configured: false,
      });
      expect(repo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('upsert', () => {
    it('сохраняет корректный график', async () => {
      await expect(service.upsert('ПССИ Ош', valid)).resolves.toMatchObject({
        subdivision: 'ПССИ Ош',
        workdayStart: '09:00',
      });
    });

    it('обрезает пробелы в названии', async () => {
      await service.upsert('  ПССИ Ош  ', valid);

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { subdivision: 'ПССИ Ош' },
      });
    });

    it('пустое название отвергает', async () => {
      await expect(service.upsert('   ', valid)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it.each([['9:00'], ['25:00'], ['09:60'], ['девять'], ['']])(
      'отвергает время в неверном формате: %s',
      async (time) => {
        await expect(
          service.upsert('ПССИ Ош', { ...valid, workdayStart: time }),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );

    it('конец раньше начала — отказ', async () => {
      // Ночная смена не поддерживается: иначе напоминание «смена ещё открыта» уходило бы
      // до начала дня.
      await expect(
        service.upsert('ПССИ Ош', {
          ...valid,
          workdayStart: '18:00',
          workdayEnd: '09:00',
        }),
      ).rejects.toThrow(/позже начала/);
    });

    it('конец равен началу — тоже отказ', async () => {
      await expect(
        service.upsert('ПССИ Ош', {
          ...valid,
          workdayStart: '09:00',
          workdayEnd: '09:00',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([[0], [-1], [25], [1.5]])(
      'отвергает часы автозакрытия: %s',
      async (hours) => {
        await expect(
          service.upsert('ПССИ Ош', { ...valid, autoCloseHours: hours }),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );
  });

  describe('remove', () => {
    it('удаляет график', async () => {
      await expect(service.remove('ПССИ Ош')).resolves.toBeUndefined();
    });

    it('если графика не было — 404, а не молчание', async () => {
      repo.delete.mockResolvedValue({ affected: 0 });

      await expect(service.remove('ПССИ Ош')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
