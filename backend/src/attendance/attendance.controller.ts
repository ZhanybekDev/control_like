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
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { APP_TIME_ZONE } from '../common/time.constants';
import { AttendanceService } from './attendance.service';
import { attendanceTexts } from '../common/i18n/attendance-texts';
import { clientIp } from './client-ip';
import { CheckoutDto } from './dto/checkout.dto';
import type { Shift } from './entities/shift.entity';
import { InitDataGuard, type RequestWithTelegramUser } from './init-data.guard';
import { formatDuration } from './duration';
import { MAX_PHOTO_BYTES } from './attendance.constants';
import {
  messageOf,
  reportResult,
  screenOf,
  type AttendanceScreen,
} from './attendance-screen';

// Файл multer, типизированный локально — как в accounts.controller.ts, чтобы не
// тянуть @types/multer.
interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

interface ShiftView {
  checkinTime: string;
  duration: string;
  flags: string[];
}

interface StateView {
  screen: AttendanceScreen;
  employee: { fullName: string };
  shift: ShiftView | null;
}

/**
 * Mini App сотрудника. Личность подтверждается подписью Telegram, а не JWT: сотрудник
 * открывает приложение из бота и в веб-интерфейс Control Like не залогинен.
 */
@Public()
@UseGuards(InitDataGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('state')
  async state(@Req() request: RequestWithTelegramUser): Promise<StateView> {
    const account = await this.resolve(request);
    const state = await this.attendance.dayState(account.id);

    return {
      screen: state.screen,
      employee: { fullName: account.fullName ?? account.username },
      shift: state.shift === null ? null : this.shiftView(state.shift),
    };
  }

  /**
   * Приход: кадр и подпись приходят одним запросом.
   *
   * Геопозиция не собирается — приложение её не запрашивает вовсе, поэтому и
   * полей координат в запросе нет.
   */
  @Post('checkin')
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: MAX_PHOTO_BYTES } }),
  )
  async checkin(
    @Req() request: RequestWithTelegramUser,
    @UploadedFile() photo: UploadedPhoto | undefined,
  ): Promise<{ screen: AttendanceScreen; message: string; shift: ShiftView }> {
    const account = await this.resolve(request);
    if (photo === undefined || photo.buffer.length === 0) {
      throw new BadRequestException(
        attendanceTexts(account.language).PHOTO_REJECTED,
      );
    }

    const outcome = await this.attendance.openShift({
      account,
      photo: photo.buffer,
      ip: clientIp(request as Request),
    });

    return {
      screen: screenOf(outcome),
      message: messageOf(
        outcome,
        (moment) => this.formatTime(moment),
        attendanceTexts(account.language),
      ),
      shift: this.shiftView(outcome.shift),
    };
  }

  /**
   * Оставить КПД: завершить смену либо дописать отчёт к автозакрытой.
   *
   * Разбор веток — в сервисе: без него Mini App умел бы только закрывать смену,
   * и после автозакрытия оставить КПД в Telegram было бы негде, хотя именно там
   * бот его и просит.
   */
  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  async checkout(
    @Req() request: RequestWithTelegramUser,
    @Body() dto: CheckoutDto,
  ): Promise<{
    screen: AttendanceScreen;
    message: string;
    summary: {
      checkinTime: string;
      checkoutTime: string;
      duration: string;
    } | null;
  }> {
    const account = await this.resolve(request);
    const outcome = await this.attendance.submitReport({
      account,
      report: dto.report,
      ip: clientIp(request as Request),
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
    const { shift } = outcome;
    return {
      screen,
      message,
      summary:
        shift.checkoutAt === null
          ? null
          : {
              checkinTime: this.formatTime(shift.checkinAt),
              checkoutTime: this.formatTime(shift.checkoutAt),
              duration: formatDuration(
                shift.checkoutAt.getTime() - shift.checkinAt.getTime(),
              ),
            },
    };
  }

  private async resolve(request: RequestWithTelegramUser) {
    const telegramUser = request.telegramUser;
    if (telegramUser === undefined) {
      // Гвард обязателен на каждом маршруте контроллера; сюда попасть можно только
      // сняв его, и тогда падать нужно громко, а не работать без личности.
      throw new Error(
        'InitDataGuard не выполнился: личность сотрудника не установлена',
      );
    }
    return this.attendance.resolveAccount(telegramUser.id);
  }

  private shiftView(shift: Shift): ShiftView {
    const end = shift.checkoutAt ?? new Date();
    return {
      checkinTime: this.formatTime(shift.checkinAt),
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
