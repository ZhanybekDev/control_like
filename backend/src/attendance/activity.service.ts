import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { APP_TIME_ZONE } from '../common/time.constants';
import { describeFlags } from './attendance-flags';
import { formatDuration } from './duration';
import { FLAG_LATE } from './attendance.constants';
import { Shift } from './entities/shift.entity';

const TASK_STATUS_ACCEPTED = 'Принято';

export interface ActivityRow {
  accountId: number;
  fullName: string;
  /** ПССИ / подразделение: по нему делится список, когда людей сотни. */
  pssiName: string;
  /**
   * Привязан ли Telegram. Без него сотрудник физически не может отметиться, поэтому
   * «не записал» и «не подключён» — разные состояния: за первым идут, второе решается
   * подключением, а не разговором с человеком.
   */
  linked: boolean;
  shifts: number;
  hours: number;
  late: number;
  flagged: number;
  /** Смен с написанным отчётом — то самое «пишет КПД или нет». */
  reports: number;
  tasksAccepted: number;
  tasksTotal: number;
  proposals: number;
}

export interface ShiftRow {
  id: number;
  date: string;
  checkinTime: string;
  checkoutTime: string | null;
  duration: string | null;
  isOpen: boolean;
  flags: string[];
  flagsTitle: string;
  report: string | null;
}

export interface EmployeeCard {
  accountId: number;
  fullName: string;
  month: string;
  hours: number;
  shifts: ShiftRow[];
  tasks: { id: number; title: string; status: string; createdAt: string }[];
  proposals: {
    id: number;
    description: string;
    status: string;
    createdAt: string;
  }[];
}

interface Period {
  start: Date;
  end: Date;
  title: string;
}

@Injectable()
export class ActivityService {
  constructor(
    @InjectRepository(Shift) private readonly shifts: Repository<Shift>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
  ) {}

  /**
   * Сводка за месяц: одна строка на сотрудника.
   *
   * Считается тремя запросами (смены, задачи, предложения) с группировкой в базе, а не
   * обходом сотрудников: иначе на тридцати человеках это тридцать запросов на раздел, и
   * страница упирается в общий Throttler.
   *
   * Задачи и предложения ссылаются на `user`, смены — на `account`. Ключ логина —
   * `COALESCE(telegramUsername, username)`: именно так его заводит `ensureLoginUser`
   * (см. миграцию AddUserDisabledAt). Сравнивать через `OR` по двум столбцам нельзя —
   * ник в Telegram может совпасть с ЛОГИНОМ другого сотрудника, и тогда аккаунт
   * матчится на две строки `user`, а задачи считаются дважды или приписываются чужие.
   */
  async monthSummary(
    month: string,
  ): Promise<{ month: string; rows: ActivityRow[] }> {
    const period = this.monthPeriod(month);

    const accounts = await this.accounts.find({
      where: { isActive: true },
      order: { fullName: 'ASC', username: 'ASC' },
    });

    const shiftStats = await this.shiftStats(period);
    const taskStats = await this.taskStats(period);
    const proposalStats = await this.proposalStats(period);

    const rows = accounts.map((account) => {
      const shifts = shiftStats.get(account.id);
      const tasks = taskStats.get(account.id);
      return {
        accountId: account.id,
        fullName: account.fullName ?? account.username,
        pssiName: account.pssiName,
        linked: account.telegramChatId !== null,
        shifts: shifts?.shifts ?? 0,
        hours: shifts?.hours ?? 0,
        late: shifts?.late ?? 0,
        flagged: shifts?.flagged ?? 0,
        reports: shifts?.reports ?? 0,
        tasksAccepted: tasks?.accepted ?? 0,
        tasksTotal: tasks?.total ?? 0,
        proposals: proposalStats.get(account.id) ?? 0,
      };
    });

    return { month: period.title, rows };
  }

  async employeeCard(accountId: number, month: string): Promise<EmployeeCard> {
    const period = this.monthPeriod(month);
    const account = await this.accounts.findOneByOrFail({ id: accountId });

    // Период отбирает база по индексу shift_checkinAt_idx: выбирать всю историю
    // сотрудника ради одного месяца — линейный рост на каждое открытие карточки.
    const inPeriod = await this.shifts
      .createQueryBuilder('shift')
      .where('shift."accountId" = :accountId', { accountId })
      .andWhere('shift."checkinAt" >= :start AND shift."checkinAt" < :end', {
        start: period.start,
        end: period.end,
      })
      .orderBy('shift."checkinAt"', 'ASC')
      .getMany();

    const tasks = await this.rawTasks(accountId, period);
    const proposals = await this.rawProposals(accountId, period);

    return {
      accountId,
      fullName: account.fullName ?? account.username,
      month: period.title,
      hours: this.sumHours(inPeriod),
      shifts: inPeriod.map((shift) => this.shiftRow(shift)),
      tasks,
      proposals,
    };
  }

  async shiftsOfDay(day: string, onlyFlagged: boolean): Promise<ShiftRow[]> {
    const period = this.dayPeriod(day);
    const shifts = await this.shifts
      .createQueryBuilder('shift')
      .where('shift."checkinAt" >= :start AND shift."checkinAt" < :end', {
        start: period.start,
        end: period.end,
      })
      .orderBy('shift."checkinAt"', 'ASC')
      .getMany();

    return shifts
      .filter((shift) => !onlyFlagged || shift.flags.length > 0)
      .map((shift) => this.shiftRow(shift));
  }

  /** Одна смена в том же виде, в каком её показывает карточка. */
  async shiftRowOf(shiftId: number): Promise<ShiftRow> {
    const shift = await this.shifts.findOneByOrFail({ id: shiftId });
    return this.shiftRow(shift);
  }

  private async shiftStats(period: Period): Promise<
    Map<
      number,
      {
        shifts: number;
        hours: number;
        late: number;
        flagged: number;
        reports: number;
      }
    >
  > {
    const rows = await this.shifts
      .createQueryBuilder('shift')
      .select('shift."accountId"', 'accountId')
      .addSelect('count(*)::int', 'shifts')
      .addSelect(
        `coalesce(sum(EXTRACT(EPOCH FROM (shift."checkoutAt" - shift."checkinAt"))) FILTER (WHERE shift."checkoutAt" IS NOT NULL), 0)`,
        'seconds',
      )
      .addSelect(
        `count(*) FILTER (WHERE :late = ANY(shift."flags"))::int`,
        'late',
      )
      .addSelect(
        `count(*) FILTER (WHERE cardinality(shift."flags") > 0)::int`,
        'flagged',
      )
      // Смен с написанным отчётом — то самое «пишет КПД или нет».
      .addSelect(
        `count(*) FILTER (WHERE shift."report" IS NOT NULL)::int`,
        'reports',
      )
      .where('shift."checkinAt" >= :start AND shift."checkinAt" < :end', {
        start: period.start,
        end: period.end,
      })
      .setParameter('late', FLAG_LATE)
      .groupBy('shift."accountId"')
      .getRawMany<{
        accountId: number;
        shifts: number;
        seconds: string;
        late: number;
        flagged: number;
        reports: number;
      }>();

    return new Map(
      rows.map((row) => [
        row.accountId,
        {
          shifts: row.shifts,
          hours: Math.round((Number(row.seconds) / 3600) * 10) / 10,
          late: row.late,
          flagged: row.flagged,
          reports: row.reports,
        },
      ]),
    );
  }

  private async taskStats(
    period: Period,
  ): Promise<Map<number, { total: number; accepted: number }>> {
    const rows = await this.accounts.query<
      { accountId: number; total: number; accepted: number }[]
    >(
      `
      SELECT a."id" AS "accountId",
             count(t."id")::int AS "total",
             count(t."id") FILTER (WHERE t."status" = $3)::int AS "accepted"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      LEFT JOIN "task" t
        ON t."assigneeId" = u."id" AND t."createdAt" >= $1 AND t."createdAt" < $2
      GROUP BY a."id"
      `,
      [period.start, period.end, TASK_STATUS_ACCEPTED],
    );

    return new Map(
      rows.map((row) => [
        row.accountId,
        { total: row.total, accepted: row.accepted },
      ]),
    );
  }

  private async proposalStats(period: Period): Promise<Map<number, number>> {
    const rows = await this.accounts.query<
      { accountId: number; proposals: number }[]
    >(
      `
      SELECT a."id" AS "accountId", count(p."id")::int AS "proposals"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      LEFT JOIN "proposal" p
        ON p."authorId" = u."id" AND p."createdAt" >= $1 AND p."createdAt" < $2
      GROUP BY a."id"
      `,
      [period.start, period.end],
    );

    return new Map(rows.map((row) => [row.accountId, row.proposals]));
  }

  private async rawTasks(
    accountId: number,
    period: Period,
  ): Promise<
    { id: number; title: string; status: string; createdAt: string }[]
  > {
    const rows = await this.accounts.query<
      { id: number; title: string; status: string; createdAt: Date }[]
    >(
      `
      SELECT t."id", t."title", t."status", t."createdAt"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      JOIN "task" t ON t."assigneeId" = u."id"
      WHERE a."id" = $1 AND t."createdAt" >= $2 AND t."createdAt" < $3
      ORDER BY t."createdAt" DESC
      `,
      [accountId, period.start, period.end],
    );

    return rows.map((row) => ({
      ...row,
      createdAt: this.formatDate(row.createdAt),
    }));
  }

  private async rawProposals(
    accountId: number,
    period: Period,
  ): Promise<
    { id: number; description: string; status: string; createdAt: string }[]
  > {
    const rows = await this.accounts.query<
      { id: number; description: string; status: string; createdAt: Date }[]
    >(
      `
      SELECT p."id", p."description", p."status", p."createdAt"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      JOIN "proposal" p ON p."authorId" = u."id"
      WHERE a."id" = $1 AND p."createdAt" >= $2 AND p."createdAt" < $3
      ORDER BY p."createdAt" DESC
      `,
      [accountId, period.start, period.end],
    );

    return rows.map((row) => ({
      ...row,
      createdAt: this.formatDate(row.createdAt),
    }));
  }

  /** Часы только по закрытым сменам: открытая ещё не состоялась, и подмешивать
   *  «пока что 3 часа» значит отдавать число, которое меняется между обновлениями. */
  private sumHours(shifts: Shift[]): number {
    const seconds = shifts
      .filter((shift) => shift.checkoutAt !== null)
      .reduce(
        (total, shift) =>
          total +
          ((shift.checkoutAt as Date).getTime() - shift.checkinAt.getTime()) /
            1000,
        0,
      );
    return Math.round((seconds / 3600) * 10) / 10;
  }

  /** Путь кадра или `null` — смены нет либо она создана без съёмки. */
  async photoPathOf(shiftId: number): Promise<string | null> {
    const shift = await this.shifts.findOne({
      where: { id: shiftId },
      select: { id: true, checkinPhoto: true },
    });
    return shift?.checkinPhoto ?? null;
  }

  private shiftRow(shift: Shift): ShiftRow {
    return {
      id: shift.id,
      date: this.formatDate(shift.checkinAt),
      checkinTime: this.formatTime(shift.checkinAt),
      checkoutTime:
        shift.checkoutAt === null ? null : this.formatTime(shift.checkoutAt),
      duration:
        shift.checkoutAt === null
          ? null
          : formatDuration(
              shift.checkoutAt.getTime() - shift.checkinAt.getTime(),
            ),
      isOpen: shift.checkoutAt === null,
      flags: shift.flags,
      flagsTitle: describeFlags(shift.flags),
      report: shift.report,
    };
  }

  /** Границы месяца по местной полуночи: иначе смены на стыке месяцев уезжают в чужой. */
  private monthPeriod(month: string): Period {
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new BadRequestException(
        'Месяц указывается как ГГГГ-ММ, например 2026-08.',
      );
    }
    const [year, monthNumber] = month.split('-').map(Number);
    if (monthNumber < 1 || monthNumber > 12) {
      throw new BadRequestException(
        'Месяц указывается как ГГГГ-ММ, например 2026-08.',
      );
    }
    return {
      start: this.localMidnight(year, monthNumber, 1),
      end:
        monthNumber === 12
          ? this.localMidnight(year + 1, 1, 1)
          : this.localMidnight(year, monthNumber + 1, 1),
      title: month,
    };
  }

  private dayPeriod(day: string): Period {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new BadRequestException(
        'День указывается как ГГГГ-ММ-ДД, например 2026-08-17.',
      );
    }
    const [year, month, date] = day.split('-').map(Number);
    const start = this.localMidnight(year, month, date);
    return {
      start,
      end: new Date(start.getTime() + 24 * 60 * 60 * 1000),
      title: day,
    };
  }

  /**
   * Местная полночь как момент UTC.
   *
   * Смещение зоны берётся у самой зоны, а не хардкодится: Asia/Bishkek сейчас +06 без
   * перехода на летнее время, но хардкод сломался бы молча, если это изменится.
   */
  private localMidnight(year: number, month: number, day: number): Date {
    const naive = Date.UTC(year, month - 1, day, 0, 0, 0);
    const probe = new Date(naive);
    const offsetMinutes = this.zoneOffsetMinutes(probe);
    return new Date(naive - offsetMinutes * 60_000);
  }

  private zoneOffsetMinutes(moment: Date): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: APP_TIME_ZONE,
      timeZoneName: 'longOffset',
    })
      .formatToParts(moment)
      .find((part) => part.type === 'timeZoneName');
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(parts?.value ?? 'GMT+00:00');
    if (match === null) return 0;
    const sign = match[1] === '-' ? -1 : 1;
    return sign * (Number(match[2]) * 60 + Number(match[3]));
  }

  private formatTime(moment: Date): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: APP_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(moment);
  }

  private formatDate(moment: Date): string {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: APP_TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(moment);
  }
}
