import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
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
  ActivityService,
  type MyDay,
  type MyDaySlot,
} from './activity.service';
import { SaveOwnReportDto } from './dto/save-own-report.dto';
import {
  messageOf,
  reportResult,
  screenOf,
  type AttendanceScreen,
} from './attendance-screen';
import { attendanceTexts } from '../common/i18n/attendance-texts';
import { clientIp } from './client-ip';
import { CheckoutDto } from './dto/checkout.dto';
import { formatDuration } from './duration';
import { MAX_PHOTO_BYTES } from './attendance.constants';
import type { Shift } from './entities/shift.entity';
import { workDateOf } from './work-date';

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
  constructor(
    private readonly attendance: AttendanceService,
    private readonly activity: ActivityService,
  ) {}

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
      throw new BadRequestException(
        attendanceTexts(account.language).PHOTO_REJECTED,
      );
    }

    const outcome = await this.attendance.openShift({
      account,
      photo: photo.buffer,
      ip: clientIp(request),
    });

    return {
      screen: screenOf(outcome),
      message: messageOf(
        outcome,
        (moment) => this.formatTime(moment),
        attendanceTexts(account.language),
      ),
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
      doc: dto.doc,
      ip: clientIp(request),
    });

    if (outcome.kind === 'nothing-to-report') {
      throw new UnprocessableEntityException(
        attendanceTexts(account.language).NO_OPEN_SHIFT,
      );
    }

    const { screen, message } = reportResult(
      outcome,
      (moment) => this.formatTime(moment),
      attendanceTexts(account.language),
    );
    return { screen, message, shift: this.view(outcome.shift) };
  }

  /**
   * Свои дни месяца и своя смена за день.
   *
   * Маршруты НЕ ПРИНИМАЮТ идентификатор сотрудника ни в каком виде: аккаунт
   * приходит из `@CurrentUser`, то есть из подписанной куки. Подделать нечего —
   * чужой КПД не утечёт по устройству маршрута, а не по внимательности того,
   * кто однажды будет править условие внутри общего эндпоинта.
   */
  @Get('days')
  async days(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
  ): Promise<{ days: MyDaySlot[] }> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    return {
      days: await this.activity.ownDays(
        account.id,
        month ?? workDateOf(new Date()).slice(0, 7),
      ),
    };
  }

  @Get('day')
  async day(
    @CurrentUser() user: AuthenticatedUser,
    @Query('day') day?: string,
  ): Promise<MyDay> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    return this.activity.ownDay(account.id, day ?? workDateOf(new Date()));
  }

  /**
   * Переписать свой КПД за уже завершённый день.
   *
   * Открытую сегодняшнюю смену закрывает `POST checkout` — он же проставляет
   * время ухода. Здесь только текст.
   */
  @Put('report')
  @HttpCode(HttpStatus.OK)
  async saveReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveOwnReportDto,
  ): Promise<MyDay> {
    const account = await this.attendance.resolveAccountByLogin(user.username);
    await this.attendance.saveOwnReport({
      account,
      day: dto.day,
      report: dto.report,
      doc: dto.doc,
    });
    return this.activity.ownDay(account.id, dto.day);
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
