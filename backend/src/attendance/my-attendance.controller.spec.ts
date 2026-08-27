import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ActivityService } from './activity.service';
import { AttendanceService } from './attendance.service';
import { MyAttendanceController } from './my-attendance.controller';
import type { Shift } from './entities/shift.entity';

const user = { id: 1, username: 'ivan' } as AuthenticatedUser;
const request = { headers: {}, socket: {} } as unknown as Request;
// Форма файла от multer: сервису нужен только буфер.
const PHOTO = {
  buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  mimetype: 'image/jpeg',
  size: 4,
};
const account = { id: 7, isActive: true } as never;

const shift = (over: Partial<Shift> = {}): Shift =>
  ({
    id: 10,
    accountId: 7,
    workDate: '2026-08-26',
    checkinAt: new Date('2026-08-26T03:00:00Z'),
    checkoutAt: null,
    report: null,
    flags: [],
    ...over,
  }) as Shift;

describe('MyAttendanceController', () => {
  let controller: MyAttendanceController;

  const attendance = {
    resolveAccountByLogin: jest.fn(),
    dayState: jest.fn(),
    openShift: jest.fn(),
    submitReport: jest.fn(),
    saveOwnReport: jest.fn(),
  };

  const activity = {
    ownDays: jest.fn().mockResolvedValue([]),
    ownDay: jest.fn().mockResolvedValue({ day: '2026-08-27', shift: null }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    attendance.resolveAccountByLogin.mockResolvedValue(account);
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MyAttendanceController],
      providers: [
        { provide: AttendanceService, useValue: attendance },
        { provide: ActivityService, useValue: activity },
      ],
    }).compile();
    controller = module.get(MyAttendanceController);
  });

  describe('state', () => {
    it('should_report_that_nothing_is_marked_yet', async () => {
      attendance.dayState.mockResolvedValue({ screen: 'checkin', shift: null });

      await expect(controller.state(user)).resolves.toEqual({
        screen: 'checkin',
        shift: null,
      });
    });

    it('should_expose_the_work_date_so_a_shift_from_an_earlier_day_is_recognisable', async () => {
      attendance.dayState.mockResolvedValue({
        screen: 'open',
        shift: shift({ workDate: '2026-08-25' }),
      });

      const view = await controller.state(user);

      expect(view.shift?.workDate).toBe('2026-08-25');
      expect(view.shift?.checkoutTime).toBeNull();
    });
  });

  describe('checkin', () => {
    it('should_open_a_shift_and_report_the_screen_the_server_decided', async () => {
      attendance.openShift.mockResolvedValue({
        kind: 'opened',
        shift: shift(),
      });

      const view = await controller.checkin(user, request, PHOTO);

      expect(view.screen).toBe('open');
      expect(view.message).toMatch(/Приход отмечен/);
    });

    it('should_refuse_a_second_check_in_within_the_same_day', async () => {
      attendance.openShift.mockResolvedValue({
        kind: 'day-marked',
        shift: shift({ checkoutAt: new Date('2026-08-26T12:00:00Z') }),
      });

      const view = await controller.checkin(user, request, PHOTO);

      expect(view.screen).toBe('done');
      expect(view.message).toMatch(/один раз в сутки/);
    });

    // Автозакрытие могло не отработать ночью. Тогда «смена уже открыта» без даты
    // звучит как ошибка приложения — человек ту смену не помнит.
    it('should_name_the_date_of_a_shift_left_open_from_an_earlier_day', async () => {
      attendance.openShift.mockResolvedValue({
        kind: 'unfinished-earlier',
        shift: shift({ workDate: '2026-08-25' }),
      });

      const view = await controller.checkin(user, request, PHOTO);

      // Дата человеку — ДД.ММ.ГГГГ, как во всех остальных текстах проекта.
      expect(view.message).toMatch(/Не завершена смена за 25\.08\.2026/);
    });

    // Кадр обязателен и на сайте: смысл его в подтверждении присутствия, и
    // необязательный кадр этот смысл убирает.
    it('should_refuse_a_check_in_without_a_photo', async () => {
      await expect(
        controller.checkin(user, request, undefined),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(attendance.openShift).not.toHaveBeenCalled();
    });

    it('should_refuse_an_empty_file', async () => {
      await expect(
        controller.checkin(user, request, {
          ...PHOTO,
          buffer: Buffer.alloc(0),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(attendance.openShift).not.toHaveBeenCalled();
    });

    it('should_pass_the_frame_to_the_service', async () => {
      attendance.openShift.mockResolvedValue({
        kind: 'opened',
        shift: shift(),
      });

      await controller.checkin(user, request, PHOTO);

      expect(attendance.openShift).toHaveBeenCalledWith(
        expect.objectContaining({ photo: PHOTO.buffer }),
      );
    });
  });

  describe('checkout', () => {
    it('should_close_an_open_shift_with_the_report', async () => {
      attendance.submitReport.mockResolvedValue({
        kind: 'closed',
        shift: shift({ checkoutAt: new Date('2026-08-26T12:00:00Z') }),
      });

      const view = await controller.checkout(user, request, {
        report: 'Разобрал заявки и закрыл три задачи по контрактам',
      });

      expect(view.screen).toBe('done');
      expect(view.message).toMatch(/День завершён/);
      expect(view.shift?.checkoutTime).not.toBeNull();
    });

    // Вторая ветка того же действия: смену закрыл кран, а КПД с неё всё ещё ждут.
    it('should_append_the_report_to_a_shift_closed_automatically', async () => {
      attendance.submitReport.mockResolvedValue({
        kind: 'appended',
        shift: shift({
          workDate: '2026-08-25',
          checkoutAt: new Date('2026-08-25T18:00:00Z'),
          report: 'дописано',
        }),
      });

      const view = await controller.checkout(user, request, {
        report: 'Разобрал заявки и закрыл три задачи по контрактам',
      });

      expect(view.screen).toBe('done');
      expect(view.message).toMatch(/КПД сохранён/);
    });

    // Человек ответил и боту, и на сайте. Это не ошибка — он сделал ровно то,
    // что просили, и видеть отказ не должен.
    it('should_treat_a_duplicate_report_as_success', async () => {
      attendance.submitReport.mockResolvedValue({
        kind: 'already-reported',
        shift: shift({ checkoutAt: new Date('2026-08-26T12:00:00Z') }),
      });

      const view = await controller.checkout(user, request, {
        report: 'Разобрал заявки и закрыл три задачи по контрактам',
      });

      expect(view.screen).toBe('done');
      expect(view.message).toMatch(/КПД сохранён/);
    });

    it('should_refuse_when_no_shift_is_waiting_for_a_report', async () => {
      attendance.submitReport.mockResolvedValue({ kind: 'nothing-to-report' });

      await expect(
        controller.checkout(user, request, {
          report: 'Достаточно длинный отчёт о дне',
        }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });

  /**
   * Изоляция личных маршрутов.
   *
   * Проверяем не «отказ на попытку взять чужой день» — такой попытки не
   * существует. Проверяем, что **рычага нет**: аккаунт приходит из сессии, и ни
   * один параметр запроса на его выбор не влияет.
   */
  describe('свои дни и свой КПД', () => {
    beforeEach(() => {
      accountsResolved({ id: 7 });
    });

    function accountsResolved(value: { id: number }): void {
      attendance.resolveAccountByLogin.mockResolvedValue(value);
    }

    it('should_take_the_account_from_the_session_not_from_the_query', async () => {
      await controller.days(user, '2026-08');

      expect(attendance.resolveAccountByLogin).toHaveBeenCalledWith(
        user.username,
      );
      expect(activity.ownDays).toHaveBeenCalledWith(7, '2026-08');
    });

    it('should_default_the_month_to_the_current_one_in_app_timezone', async () => {
      await controller.days(user);

      const [, month] = activity.ownDays.mock.calls[0] as [number, string];
      expect(month).toMatch(/^\d{4}-\d{2}$/);
    });

    it('should_return_the_day_with_no_shift_as_a_normal_answer', async () => {
      activity.ownDay.mockResolvedValue({ day: '2026-08-20', shift: null });

      await expect(controller.day(user, '2026-08-20')).resolves.toEqual({
        day: '2026-08-20',
        shift: null,
      });
    });

    it('should_save_the_report_and_answer_with_the_fresh_day', async () => {
      activity.ownDay.mockResolvedValue({
        day: '2026-08-26',
        shift: { report: 'Разобрал заявки по контрактам' },
      });

      const view = await controller.saveReport(user, {
        day: '2026-08-26',
        report: 'Разобрал заявки по контрактам',
      });

      expect(attendance.saveOwnReport).toHaveBeenCalledWith(
        expect.objectContaining({ day: '2026-08-26' }),
      );
      expect(view.shift?.report).toBe('Разобрал заявки по контрактам');
    });
  });

  // isActive = false меняет только флаг аккаунта и НЕ отключает логин: без этой
  // проверки уволенный сотрудник отмечался бы через сайт.
  it('should_let_the_service_refuse_an_inactive_employee', async () => {
    attendance.resolveAccountByLogin.mockRejectedValue(
      new Error('Ваш доступ отключён.'),
    );

    await expect(controller.state(user)).rejects.toThrow(/отключён/);
  });
});
