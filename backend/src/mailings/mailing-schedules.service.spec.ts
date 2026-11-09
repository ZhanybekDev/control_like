import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MailingSchedule } from './entities/mailing-schedule.entity';
import { MailingSchedulesService } from './mailing-schedules.service';

// 03:00 UTC = 09:00 в Бишкеке; 04:00 UTC = 10:00.
const atBishkek = (hours: number, minutes = 0): Date =>
  new Date(Date.UTC(2026, 7, 28, hours - 6, minutes, 0));

describe('MailingSchedulesService', () => {
  let service: MailingSchedulesService;
  let repo: {
    find: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn((row: unknown) => Promise.resolve(row)),
      create: jest.fn((row: unknown) => row),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const module = await Test.createTestingModule({
      providers: [
        MailingSchedulesService,
        { provide: getRepositoryToken(MailingSchedule), useValue: repo },
      ],
    }).compile();
    service = module.get(MailingSchedulesService);
    await service.onModuleInit();
  });

  it('без своей записи отдаёт время из каталога', () => {
    expect(service.timeOf('mail.kpd')).toBe('17:30');
    expect(service.timeOf('mail.fund')).toBe('09:30');
    expect(service.timeOf('mail.contracts')).toBe('10:00');
  });

  describe('timePassed', () => {
    it('до назначенного часа — нет', () => {
      expect(service.timePassed('mail.fund', atBishkek(9, 29))).toBe(false);
    });

    it('в назначенную минуту — да', () => {
      expect(service.timePassed('mail.fund', atBishkek(9, 30))).toBe(true);
    });

    /**
     * Тик, пришедшийся на перезапуск контейнера, не должен терять рассылку на
     * весь день: условие — «время уже наступило», а не «ровно сейчас».
     */
    it('через несколько часов после назначенного — всё ещё да', () => {
      expect(service.timePassed('mail.fund', atBishkek(18))).toBe(true);
    });

    // Зона приложения, а не сервера: тесты идут под TZ=UTC, и наивное чтение
    // часов дало бы 03:29 вместо 09:29.
    it('считает время по зоне приложения, а не по зоне сервера', () => {
      // 03:29 UTC — это 09:29 в Бишкеке, то есть до 09:30.
      expect(service.timePassed('mail.fund', atBishkek(9, 29))).toBe(false);
      // А 03:31 UTC — это уже 09:31.
      expect(service.timePassed('mail.fund', atBishkek(9, 31))).toBe(true);
    });

    it('со своим временем сравнивает с ним, а не с исходным', async () => {
      repo.find.mockResolvedValue([{ mailing: 'mail.fund', sendAt: '18:00' }]);
      await service.onModuleInit();

      expect(service.timePassed('mail.fund', atBishkek(9, 31))).toBe(false);
      expect(service.timePassed('mail.fund', atBishkek(18))).toBe(true);
    });
  });

  describe('сохранение', () => {
    it('записывает время и показывает его как заданное', async () => {
      repo.find.mockResolvedValue([{ mailing: 'mail.kpd', sendAt: '11:45' }]);

      const saved = await service.save('mail.kpd', '11:45');

      expect(saved.sendAt).toBe('11:45');
      expect(saved.custom).toBe(true);
      expect(saved.defaultTime).toBe('17:30');
    });

    // Молча подставить полночь вместо мусора значило бы разослать письма ночью.
    it('мусор вместо времени отклоняет', async () => {
      await expect(service.save('mail.kpd', 'утром')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.save('mail.kpd', '25:00')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.save('mail.kpd', '9:00')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('пустое поле возвращает время из каталога', async () => {
      const reset = await service.save('mail.kpd', '  ');

      expect(repo.delete).toHaveBeenCalledWith('mail.kpd');
      expect(reset.sendAt).toBe('17:30');
      expect(reset.custom).toBe(false);
    });

    // У напоминаний о приходе время своё у каждого подразделения и живёт в
    // «Графиках смен» — здесь его быть не должно, иначе получится два места
    // для одного числа.
    it('у рассылки без расписания времени нет', async () => {
      await expect(
        service.save('mail.checkin', '10:00'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(() => service.timeOf('mail.comments')).toThrow(NotFoundException);
    });
  });

  it('в каталоге ровно четыре рассылки со временем', () => {
    const list = service.list();

    expect(list.map((item) => item.mailing)).toEqual([
      'mail.contracts',
      'mail.birthdays',
      'mail.fund',
      'mail.kpd',
    ]);
    for (const item of list) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.defaultTime).toMatch(/^\d{2}:\d{2}$/);
    }
  });
});
