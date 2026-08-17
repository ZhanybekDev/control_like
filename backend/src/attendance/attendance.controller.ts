import {
  BadRequestException,
  Body,
  ConflictException,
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
import * as texts from './attendance.texts';
import { clientIp } from './client-ip';
import { CheckoutDto } from './dto/checkout.dto';
import type { Shift } from './entities/shift.entity';
import { InitDataGuard, type RequestWithTelegramUser } from './init-data.guard';
import { MAX_PHOTO_BYTES } from './attendance.constants';
import { formatDuration } from './duration';

// Файл multer, типизированный локально — как в accounts.controller.ts, чтобы не тянуть
// @types/multer.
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
  screen: 'checkin' | 'open';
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
    const shift = await this.attendance.findOpenShift(account.id);

    return {
      screen: shift === null ? 'checkin' : 'open',
      employee: { fullName: account.fullName ?? account.username },
      shift: shift === null ? null : this.shiftView(shift),
    };
  }

  /**
   * Приход: кадр и подпись приходят одним запросом.
   *
   * Геопозиция не собирается — приложение её не запрашивает вовсе, поэтому и полей
   * координат в запросе нет.
   */
  @Post('checkin')
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: MAX_PHOTO_BYTES } }),
  )
  async checkin(
    @Req() request: RequestWithTelegramUser,
    @UploadedFile() photo: UploadedPhoto | undefined,
  ): Promise<{ screen: 'open'; message: string; shift: ShiftView }> {
    const account = await this.resolve(request);
    if (photo === undefined || photo.buffer.length === 0) {
      throw new BadRequestException(texts.PHOTO_REJECTED);
    }

    const shift = await this.attendance.openShift({
      account,
      photo: photo.buffer,
      ip: clientIp(request as Request),
    });

    if (shift === null) {
      // Двойной тап или два параллельных запроса: смену создал первый, кадр второго уже
      // удалён. Показываем состояние вместо ошибки — сотрудник не виноват.
      const open = await this.attendance.findOpenShift(account.id);
      if (open === null) {
        // Вставку отклонил индекс, но открытой смены уже нет: её закрыли между двумя
        // запросами. Это состояние гонки, а не ошибка данных.
        throw new ConflictException(texts.NO_OPEN_SHIFT);
      }
      return {
        screen: 'open',
        message: texts.alreadyOpen(this.formatTime(open.checkinAt)),
        shift: this.shiftView(open),
      };
    }

    return {
      screen: 'open',
      message: texts.checkinDone(this.formatTime(shift.checkinAt)),
      shift: this.shiftView(shift),
    };
  }

  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  async checkout(
    @Req() request: RequestWithTelegramUser,
    @Body() dto: CheckoutDto,
  ): Promise<{
    screen: 'done';
    message: string;
    summary: { checkinTime: string; checkoutTime: string; duration: string };
  }> {
    const account = await this.resolve(request);
    const shift = await this.attendance.closeShift({
      account,
      report: dto.report,
      ip: clientIp(request as Request),
    });

    if (shift === null || shift.checkoutAt === null) {
      throw new UnprocessableEntityException(texts.NO_OPEN_SHIFT);
    }

    return {
      screen: 'done',
      message: texts.checkoutDone(this.formatTime(shift.checkoutAt)),
      summary: {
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
