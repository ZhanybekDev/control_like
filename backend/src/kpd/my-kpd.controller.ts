import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Query,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { KpdService } from './kpd.service';
import {
  KpdActivityService,
  type MyDay,
  type MyDaySlot,
} from './kpd-activity.service';
import { SaveReportDto } from './dto/save-report.dto';
import { workDateOf } from './work-date';

/**
 * Свой КПД в веб-интерфейсе.
 *
 * Права не требуются: собственный отчёт не администраторская функция, как и
 * доска заданий. Кто это — решает JWT.
 *
 * Маршруты НЕ ПРИНИМАЮТ идентификатор сотрудника ни в каком виде: аккаунт
 * приходит из `@CurrentUser`, то есть из подписанной куки. Подделать нечего —
 * чужой КПД не утечёт по устройству маршрута, а не по внимательности того, кто
 * однажды будет править условие внутри общего эндпоинта.
 */
@Controller('kpd/me')
export class MyKpdController {
  constructor(
    private readonly kpd: KpdService,
    private readonly activity: KpdActivityService,
  ) {}

  /** Свой КПД за сегодня — то, что показывает карточка на Главной. */
  @Get()
  async today(@CurrentUser() user: AuthenticatedUser): Promise<MyDay> {
    const account = await this.kpd.resolveAccountByLogin(user.username);
    return this.activity.ownDay(account.id, workDateOf(new Date()));
  }

  @Get('days')
  async days(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
  ): Promise<{ days: MyDaySlot[] }> {
    const account = await this.kpd.resolveAccountByLogin(user.username);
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
    const account = await this.kpd.resolveAccountByLogin(user.username);
    return this.activity.ownDay(account.id, day ?? workDateOf(new Date()));
  }

  /**
   * Написать или переписать свой КПД за сегодня либо за любой прошедший день.
   *
   * `PUT`, а не `POST`: запись за день одна, и повтор запроса приводит к тому же
   * состоянию. Ограничения по давности нет — забытый день закрывает сам
   * сотрудник, а не администратор по его просьбе.
   */
  @Put('report')
  @HttpCode(HttpStatus.OK)
  async saveReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveReportDto,
  ): Promise<MyDay> {
    const account = await this.kpd.resolveAccountByLogin(user.username);
    const saved = await this.kpd.saveReport({
      account,
      day: dto.day,
      report: dto.report,
      doc: dto.doc,
    });
    return this.activity.ownDay(account.id, saved.workDate);
  }
}
