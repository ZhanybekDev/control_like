import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { KpdService } from './kpd.service';
import {
  KpdActivityService,
  type ActivityRow,
  type DayReport,
  type DaySlot,
  type EmployeeCard,
  type ReportRow,
} from './kpd-activity.service';
import { EditReportDto } from './dto/edit-report.dto';
import { workDateOf } from './work-date';

// Excel и Numbers исполняют ячейку, начинающуюся с этих символов, как формулу. Отчёт
// пишет сотрудник, а открывает файл руководитель — без экранирования это готовый канал
// для запуска чужого выражения на его машине.
const CSV_FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];
const CSV_DELIMITER = ';';
// Без BOM Excel ломает кириллицу.
const CSV_BOM = '﻿';

/**
 * Панель администратора: КПД сотрудников.
 *
 * Здесь обычная авторизация Control Like — JWT и право `kpd.*`, а не подпись
 * Telegram: руководитель работает в веб-интерфейсе под своим логином.
 */
@Controller('kpd/activity')
export class KpdAdminController {
  constructor(
    private readonly activity: KpdActivityService,
    private readonly kpd: KpdService,
  ) {}

  /**
   * Правка КПД. Помечает запись как исправленную администратором: переписанный
   * отчёт не должен выглядеть как написанный сотрудником.
   */
  @RequirePermission('kpd.manage')
  @Patch('report/:reportId')
  async editReport(
    @Param('reportId', ParseIntPipe) reportId: number,
    @Body() dto: EditReportDto,
  ): Promise<ReportRow> {
    await this.kpd.updateReport(reportId, {
      report: dto.report,
      doc: dto.doc,
    });
    return this.activity.reportRowOf(reportId);
  }

  @RequirePermission('kpd.manage')
  @Delete('report/:reportId')
  async deleteReport(
    @Param('reportId', ParseIntPipe) reportId: number,
  ): Promise<void> {
    await this.kpd.deleteReport(reportId);
  }

  @RequirePermission('kpd.view')
  @Get()
  async summary(
    @Query('month') month?: string,
  ): Promise<{ month: string; rows: ActivityRow[] }> {
    return this.activity.monthSummary(month ?? this.currentMonth());
  }

  @RequirePermission('kpd.view')
  @Get('day')
  async day(@Query('day') day?: string): Promise<DayReport> {
    return this.activity.dayReport(day ?? this.currentDay());
  }

  @RequirePermission('kpd.view')
  @Get('days')
  async days(@Query('month') month?: string): Promise<{ days: DaySlot[] }> {
    return {
      days: await this.activity.daysOfMonth(month ?? this.currentMonth()),
    };
  }

  @RequirePermission('kpd.view')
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
      'Дней с КПД',
      'Задач принято',
      'Задач всего',
      'Предложений',
      'Родное подразделение',
      'Откомандирован в',
    ];
    const lines = [header.join(CSV_DELIMITER)];
    for (const row of rows) {
      lines.push(
        [
          csvSafe(row.fullName),
          csvSafe(row.pssiName),
          row.linked ? 'подключён' : 'не подключён',
          row.reports,
          row.tasksAccepted,
          row.tasksTotal,
          row.proposals,
          csvSafe(row.homePssiName),
          csvSafe(row.secondedTo ?? ''),
        ].join(CSV_DELIMITER),
      );
    }

    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="kpd-${target}.csv"`,
    );
    return CSV_BOM + lines.join('\r\n') + '\r\n';
  }

  @RequirePermission('kpd.view')
  @Get('employee/:accountId')
  async employee(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query('month') month?: string,
  ): Promise<EmployeeCard> {
    return this.activity.employeeCard(accountId, month ?? this.currentMonth());
  }

  /**
   * Умолчания считаются в зоне приложения, а не по часам сервера.
   *
   * Контейнер живёт в UTC, и `new Date().getDate()` первые шесть часов бишкекских
   * суток отдавал вчерашнее число: сотрудник, открывший раздел в 03:00, видел не тот
   * день. `workDateOf` — та же функция, которой запись помечает свой календарный день,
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
