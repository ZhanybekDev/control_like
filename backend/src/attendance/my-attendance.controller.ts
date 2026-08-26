import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { APP_TIME_ZONE } from '../common/time.constants';
import { AttendanceService } from './attendance.service';
import {
  messageOf,
  screenOf,
  type AttendanceScreen,
} from './attendance-screen';
import * as texts from './attendance.texts';
import { clientIp } from './client-ip';
import { CheckoutDto } from './dto/checkout.dto';
import { formatDuration } from './duration';
import type { Shift } from './entities/shift.entity';

interface ShiftView {
  workDate: string;
  checkinTime: string;
  checkoutTime: string | null;
  duration: string;
  hasReport: boolean;
  flags: string[];
}

interface DayView {
  screen: AttendanceScreen;
  shift: ShiftView | null;
}

interface ActionView extends DayView {
  message: string;
}

/**
 * Свой рабочий день на сайте.
 *
 * Отдельный контроллер, а не маршруты в `AttendanceController`: тот помечен
 * `@Public()` и опирается на подпись Telegram, и один недосмотр в общем
 * контроллере открыл бы веб-маршрут наружу. Логика при этом общая —
 * `AttendanceService`, — чтобы два входа не разошлись в правилах.
 *
 * Права не требуются: собственный рабочий день не администраторская функция,
 * как и доска заданий. Кто это — решает JWT.
 */
@Controller('attendance/me')
export class MyAttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get()
  async state(@CurrentUser() user: AuthenticatedUser): Promise<DayView> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    const state = await this.attendance.dayState(account.id);
    return { screen: state.screen, shift: this.view(state.shift) };
  }

  @Post('checkin')
  @HttpCode(HttpStatus.OK)
  async checkin(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<ActionView> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    const outcome = await this.attendance.openShift({
      account,
      ip: clientIp(request),
    });

    return {
      screen: screenOf(outcome),
      message: messageOf(outcome, (moment) => this.formatTime(moment)),
      shift: this.view(outcome.shift),
    };
  }

  /**
   * Завершить день с КПД либо дописать КПД к смене, закрытой автоматически.
   *
   * Две ветки в одном маршруте, потому что для сотрудника это одно действие —
   * «оставить КПД». Какая смена ждёт отчёта, знает сервер: закрывать нечего,
   * если смена уже закрыта краном, но отчёт с неё всё ещё ждут.
   */
  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  async checkout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Body() dto: CheckoutDto,
  ): Promise<ActionView> {
    const account = await this.attendance.resolveAccountByLogin(user.username);

    const open = await this.attendance.findOpenShift(account.id);
    if (open !== null) {
      const shift = await this.attendance.closeShift({
        account,
        report: dto.report,
        ip: clientIp(request),
      });
      if (shift === null || shift.checkoutAt === null) {
        // Смену закрыли между чтением и записью — автозакрытием или вторым
        // окном. Отчёт не потерян: он допишется веткой ниже при следующем
        // запросе, а молча отвечать «готово» нельзя.
        throw new UnprocessableEntityException(texts.NO_OPEN_SHIFT);
      }
      return {
        screen: 'done',
        message: texts.checkoutDone(this.formatTime(shift.checkoutAt)),
        shift: this.view(shift),
      };
    }

    const awaiting = await this.attendance.findShiftAwaitingReport(account.id);
    if (awaiting === null) {
      throw new UnprocessableEntityException(texts.NO_OPEN_SHIFT);
    }
    const saved = await this.attendance.appendReport(awaiting.id, dto.report);
    if (saved === null) {
      // Отчёт уже появился — человек ответил и боту, и на сайте. Показываем
      // итог, а не ошибку: он сделал ровно то, что просили.
      const state = await this.attendance.dayState(account.id);
      return {
        screen: state.screen,
        message: texts.reportSaved,
        shift: this.view(state.shift),
      };
    }
    return {
      screen: 'done',
      message: texts.reportSaved,
      shift: this.view(saved),
    };
  }

  private view(shift: Shift | null): ShiftView | null {
    if (shift === null) return null;
    const end = shift.checkoutAt ?? new Date();
    return {
      workDate: shift.workDate,
      checkinTime: this.formatTime(shift.checkinAt),
      checkoutTime:
        shift.checkoutAt === null ? null : this.formatTime(shift.checkoutAt),
      duration: formatDuration(end.getTime() - shift.checkinAt.getTime()),
      hasReport: shift.report !== null,
      flags: shift.flags,
    };
  }

  private formatTime(moment: Date): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: APP_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(moment);
  }
}
