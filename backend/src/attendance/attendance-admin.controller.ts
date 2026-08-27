import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Put,
  Param,
  ParseIntPipe,
  Query,
  NotFoundException,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  ActivityService,
  type DayReport,
  type DaySlot,
  type ActivityRow,
  type EmployeeCard,
  type ShiftRow,
} from './activity.service';
import { AttendanceService } from './attendance.service';
import { PhotoError, PhotoStorage } from './photo-storage';
import { EditShiftDto } from './dto/edit-shift.dto';
import { ShiftScheduleDto } from './dto/shift-schedule.dto';
import type { ShiftSchedule } from './entities/shift-schedule.entity';
import { ShiftScheduleService } from './shift-schedule.service';
import { workDateOf } from './work-date';

// Excel и Numbers исполняют ячейку, начинающуюся с этих символов, как формулу. Отчёт
// пишет сотрудник, а открывает файл руководитель — без экранирования это готовый канал
// для запуска чужого выражения на его машине.
const CSV_FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];
const CSV_DELIMITER = ';';
// Без BOM Excel ломает кириллицу.
const CSV_BOM = '﻿';

/**
 * Панель администратора: активность сотрудников.
 *
 * Здесь обычная авторизация Control Like — JWT и роль admin, а не подпись Telegram:
 * руководитель работает в веб-интерфейсе под своим логином.
 */
@Controller('attendance/activity')
export class AttendanceAdminController {
  constructor(
    private readonly activity: ActivityService,
    private readonly schedules: ShiftScheduleService,
    private readonly attendance: AttendanceService,
    private readonly photos: PhotoStorage,
  ) {}

  /**
   * Правка смены. Помечает её флагом «правил администратор»: исправленная смена не
   * должна выглядеть как записанная сотрудником.
   */
  @RequirePermission('attendance.manage')
  @Patch('shift/:shiftId')
  async editShift(
    @Param('shiftId', ParseIntPipe) shiftId: number,
    @Body() dto: EditShiftDto,
  ): Promise<ShiftRow> {
    await this.attendance.updateShift(shiftId, {
      checkinAt: dto.checkinAt,
      checkoutAt: dto.checkoutAt,
      report: dto.report,
    });
    return this.activity.shiftRowOf(shiftId);
  }

  /** Удаление смены вместе с кадром: файл без строки никому не нужен. */
  @RequirePermission('attendance.manage')
  @Delete('shift/:shiftId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteShift(
    @Param('shiftId', ParseIntPipe) shiftId: number,
  ): Promise<void> {
    await this.attendance.deleteShift(shiftId);
  }

  /** Графики смен по подразделениям — редактируются на странице конфигурации. */
  @RequirePermission('attendance.view')
  @Get('schedules')
  async listSchedules(): Promise<ShiftSchedule[]> {
    return this.schedules.findAll();
  }

  // PUT по названию подразделения: строка либо создаётся, либо обновляется. Отдельный
  // POST не нужен — у графика нет своей личности помимо подразделения.
  @RequirePermission('attendance.manage')
  @Put('schedules/:subdivision')
  async saveSchedule(
    @Param('subdivision') subdivision: string,
    @Body() dto: ShiftScheduleDto,
  ): Promise<ShiftSchedule> {
    return this.schedules.upsert(subdivision, dto);
  }

  @RequirePermission('attendance.manage')
  @Delete('schedules/:subdivision')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeSchedule(
    @Param('subdivision') subdivision: string,
  ): Promise<void> {
    await this.schedules.remove(subdivision);
  }

  @RequirePermission('attendance.view')
  @Get()
  async summary(
    @Query('month') month?: string,
  ): Promise<{ month: string; rows: ActivityRow[] }> {
    return this.activity.monthSummary(month ?? this.currentMonth());
  }

  /**
   * Лента КПД за день: что написали и от кого отчёта нет.
   *
   * Право `attendance.view`, как и у остального раздела: здесь тексты отчётов и
   * поимённые списки не сдавших — это персональные данные, а не публичная сводка.
   */
  @RequirePermission('attendance.view')
  @Get('day')
  async day(@Query('day') day?: string): Promise<DayReport> {
    return this.activity.dayReport(day ?? this.currentDay());
  }

  /** Дни месяца со счётчиками — навигация для ленты. */
  @RequirePermission('attendance.view')
  @Get('days')
  async days(@Query('month') month?: string): Promise<{ days: DaySlot[] }> {
    return {
      days: await this.activity.daysOfMonth(month ?? this.currentMonth()),
    };
  }

  @RequirePermission('attendance.view')
  @Get('export.csv')
  async exportCsv(
    @Res({ passthrough: true }) response: Response,
    @Query('month') month?: string,
  ) {
    const target = month ?? this.currentMonth();
    const { rows } = await this.activity.monthSummary(target);

    const header = [
      'Сотрудник',
      'ПССИ',
      'Telegram',
      'Смен',
      'Часов',
      'Опозданий',
      'С флагами',
      'Отчётов',
      'Задач принято',
      'Задач всего',
      'Предложений',
    ];
    const lines = [header.join(CSV_DELIMITER)];
    for (const row of rows) {
      lines.push(
        [
          csvSafe(row.fullName),
          csvSafe(row.pssiName),
          row.linked ? 'подключён' : 'не подключён',
          row.shifts,
          row.hours,
          row.late,
          row.flagged,
          row.reports,
          row.tasksAccepted,
          row.tasksTotal,
          row.proposals,
        ].join(CSV_DELIMITER),
      );
    }

    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="activity-${target}.csv"`,
    );
    return CSV_BOM + lines.join('\r\n') + '\r\n';
  }

  @RequirePermission('attendance.view')
  @Get('employee/:accountId')
  async employee(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query('month') month?: string,
  ): Promise<EmployeeCard> {
    return this.activity.employeeCard(accountId, month ?? this.currentMonth());
  }

  /** Кадр прихода. Отдаётся только администратору: это фотографии людей. */
  @RequirePermission('attendance.view')
  @Get('photo/:shiftId')
  async photo(
    @Param('shiftId', ParseIntPipe) shiftId: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const relativePath = await this.activity.photoPathOf(shiftId);
    if (relativePath === null) {
      // И «смены нет», и «смена без кадра» — 404: у обоих один ответ для
      // клиента, а различать их в интерфейсе незачем.
      throw new NotFoundException('Кадр не найден.');
    }

    let absolute: string;
    try {
      absolute = this.photos.resolvePath(relativePath);
    } catch (cause) {
      if (cause instanceof PhotoError) {
        // Путь в колонке ведёт наружу хранилища — отдавать нечего.
        throw new NotFoundException('Кадр не найден.');
      }
      throw cause;
    }

    try {
      await stat(absolute);
    } catch {
      throw new NotFoundException('Кадр не найден.');
    }

    response.setHeader('Content-Type', 'image/jpeg');
    return new StreamableFile(createReadStream(absolute));
  }

  /**
   * Умолчания считаются в зоне приложения, а не по часам сервера.
   *
   * Контейнер живёт в UTC, и `new Date().getDate()` первые шесть часов бишкекских
   * суток отдавал вчерашнее число: сотрудник, открывший раздел в 03:00, видел не тот
   * день. `workDateOf` — та же функция, которой смена помечает свой календарный день,
   * поэтому умолчание и данные считаются по одному календарю.
   */
  private currentMonth(): string {
    return workDateOf(new Date()).slice(0, 7);
  }

  private currentDay(): string {
    return workDateOf(new Date());
  }
}

export function csvSafe(value: string | null): string {
  const text = (value ?? '').replace(/\r\n|\r|\n/g, ' ');
  const escaped = CSV_FORMULA_PREFIXES.some((prefix) => text.startsWith(prefix))
    ? `'${text}`
    : text;
  return escaped.includes(CSV_DELIMITER) || escaped.includes('"')
    ? `"${escaped.replace(/"/g, '""')}"`
    : escaped;
}
