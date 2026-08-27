import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { APP_TIME_ZONE } from '../common/time.constants';
import { AttendanceService } from './attendance.service';
import {
  messageOf,
  reportResult,
  screenOf,
  type AttendanceScreen,
} from './attendance-screen';
import * as texts from './attendance.texts';
import { clientIp } from './client-ip';
import { CheckoutDto } from './dto/checkout.dto';
import { formatDuration } from './duration';
import { MAX_PHOTO_BYTES } from './attendance.constants';
import type { Shift } from './entities/shift.entity';

// Файл multer, типизированный локально — как в accounts.controller.ts, чтобы не
// тянуть @types/multer.
interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

interface ShiftView {
  workDate: string;
  checkinTime: string;
  checkoutTime: string | null;
  duration: string;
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

  /**
   * Приход с сайта. Кадр обязателен так же, как в Telegram: смысл кадра — в
   * подтверждении присутствия, и необязательный кадр этот смысл убирает. Нет
   * камеры на рабочем ПК — сотрудник отмечается из Telegram с телефона.
   */
  @Post('checkin')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: MAX_PHOTO_BYTES } }),
  )
  async checkin(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @UploadedFile() photo: UploadedPhoto | undefined,
  ): Promise<ActionView> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    if (photo === undefined || photo.buffer.length === 0) {
      throw new BadRequestException(texts.PHOTO_REJECTED);
    }

    const outcome = await this.attendance.openShift({
      account,
      photo: photo.buffer,
      ip: clientIp(request),
    });

    return {
      screen: screenOf(outcome),
      message: messageOf(outcome, (moment) => this.formatTime(moment)),
      shift: this.view(outcome.shift),
    };
  }

  /**
   * Оставить КПД: завершить смену либо дописать отчёт к автозакрытой.
   *
   * Для сотрудника это одно действие, поэтому и маршрут один. Какая ветка
   * нужна, решает сервис — тот же, что обслуживает Telegram: воспроизводить
   * разбор в двух контроллерах значило бы позволить им разойтись.
   */
  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  async checkout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Body() dto: CheckoutDto,
  ): Promise<ActionView> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    const outcome = await this.attendance.submitReport({
      account,
      report: dto.report,
      ip: clientIp(request),
    });

    if (outcome.kind === 'nothing-to-report') {
      throw new UnprocessableEntityException(texts.NO_OPEN_SHIFT);
    }

    const { screen, message } = reportResult(outcome, (moment) =>
      this.formatTime(moment),
    );
    return { screen, message, shift: this.view(outcome.shift) };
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
