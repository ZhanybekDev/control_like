import { BadRequestException, Injectable } from '@nestjs/common';
import { effectiveSubdivision } from '../accounts/lib/secondment';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, LessThan, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { User } from '../users/entities/user.entity';
import { RolesService } from '../roles/roles.service';
import { loginUsernameOf } from '../common/login-username';
import { APP_TIME_ZONE } from '../common/time.constants';
import { describeFlags } from './attendance-flags';
import { formatDuration } from './duration';
import { FLAG_LATE } from './attendance.constants';
import { Shift } from './entities/shift.entity';
import { reportDocText, sanitizeReportDoc } from './report-doc';
import { isWeekendDay, workDateOf } from './work-date';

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
  reportFormat: 'text' | 'doc';
  /**
   * Отчёт без разметки — для формы правки администратором.
   *
   * Администратор правит ТЕКСТ: форматирование это дело автора. Показать ему
   * сам документ значило бы предложить редактировать JSON руками.
   */
  reportPlain: string | null;
}

/** Запись ленты: сданный КПД вместе с обстоятельствами дня. */
export interface DayEntry {
  shiftId: number;
  accountId: number;
  fullName: string;
  pssiName: string;
  checkinTime: string;
  checkoutTime: string | null;
  duration: string | null;
  isOpen: boolean;
  flags: string[];
  flagsTitle: string;
  report: string;
  reportFormat: 'text' | 'doc';
}

export interface DayPerson {
  accountId: number;
  fullName: string;
  pssiName: string;
}

/**
 * Отметившийся, у которого КПД ещё нет.
 *
 * Время здесь не для полноты: пока отчёта нет, оно единственное, что вообще известно
 * про день этого человека. Без него список отвечает «не написал» на вопрос «а он
 * сегодня приходил и во сколько ушёл».
 */
export type DayWithoutReport = DayPerson & {
  // Смена у него есть — значит есть и кадр прихода, который лента показывает
  // обложкой карточки.
  shiftId: number;
  // Роль этого человека КПД не сдаёт: пустой отчёт у него — норма, а не
  // недоработка, и лента обязана различать одно от другого.
  writesKpd: boolean;
  checkinTime: string;
  checkoutTime: string | null;
  duration: string | null;
  isOpen: boolean;
  /** Опоздание и прочие пометки смены: без отчёта они тем более к делу. */
  flags: string[];
  flagsTitle: string;
};

export interface DayReport {
  day: string;
  /** Только смены с написанным КПД, по времени сдачи: кто сдал раньше — тот выше. */
  entries: DayEntry[];
  /**
   * Отметились, КПД нет. `isOpen` разделяет два разных разговора: «смена ещё идёт,
   * отчёт впереди» и «ушёл и не написал».
   */
  withoutReport: DayWithoutReport[];
  /**
   * Смены за этот день нет вовсе. `linked` отделяет дисциплину от техники: без
   * привязанного Telegram сотрудник отметиться физически не может.
   */
  absent: (DayPerson & { linked: boolean })[];
}

export interface DaySlot {
  date: string;
  reports: number;
  checkins: number;
  absent: number;
  /** Суббота или воскресенье: иначе «не отметились сорок человек» читается как авария. */
  isWeekend: boolean;
}

/** Состояние своего дня глазами сотрудника. */
export type MyDayState = 'reported' | 'no_report' | 'absent';

export interface MyDaySlot {
  date: string;
  state: MyDayState;
  isWeekend: boolean;
}

/**
 * Своя смена за день.
 *
 * Ни `accountId`, ни имени: сотрудник смотрит себя, и напоминать ему, кто он,
 * незачем. Отсутствие этих полей — не экономия, а граница: в личный ответ
 * нечего подставить о ком-то другом.
 */
export interface MyShiftView {
  checkinTime: string;
  checkoutTime: string | null;
  duration: string | null;
  isOpen: boolean;
  flags: string[];
  flagsTitle: string;
  report: string | null;
  reportFormat: 'text' | 'doc';
}

export interface MyDay {
  day: string;
  shift: MyShiftView | null;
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

// Шаг обхода дней месяца. Зона приложения без перехода на летнее время, поэтому
// сутки ровные; `localMidnight` всё равно берёт смещение у самой зоны.
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ActivityService {
  constructor(
    @InjectRepository(Shift) private readonly shifts: Repository<Shift>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly roles: RolesService,
  ) {}

  /**
   * Кто из этих людей КПД не сдаёт — по признаку их роли.
   *
   * Роль лежит на логине (`user`), а не на сотруднике, поэтому сопоставление
   * идёт через ключ логина — ту же формулу, по которой логин и заводится.
   *
   * Освобождённых ролей обычно нет вовсе: тогда возвращается пустое множество,
   * не потревожив базу вторым запросом.
   */
  private async accountsExemptFromKpd(
    accounts: Account[],
  ): Promise<Set<number>> {
    const exemptRoles = await this.roles.roleCodesWithoutKpd();
    if (exemptRoles.length === 0) return new Set();

    const logins = await this.users.find({
      where: { role: In(exemptRoles) },
      select: { username: true },
    });
    const exemptLogins = new Set(
      logins.map((login) => login.username.toLowerCase()),
    );
    return new Set(
      accounts
        .filter((account) => exemptLogins.has(loginUsernameOf(account)))
        .map((account) => account.id),
    );
  }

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

    // Подразделение в сводке — то, где человек работал в конце этого месяца:
    // сводку открывают за прошедший период, и «сегодня» о нём ничего не говорит.
    const onDate = this.dayKey(new Date(period.end.getTime() - DAY_MS));

    const rows = accounts.map((account) => {
      const shifts = shiftStats.get(account.id);
      const tasks = taskStats.get(account.id);
      return {
        accountId: account.id,
        fullName: account.fullName ?? account.username,
        pssiName: effectiveSubdivision(account, onDate),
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

  /**
   * Что команда написала за день и от кого отчёта нет.
   *
   * День отбирается по колонке `workDate`, а не по диапазону `checkinAt`: `workDate`
   * и есть календарный день смены по решению приложения — по нему стоит уникальный
   * индекс `one_shift_per_day`, и смена с 23:50 до 00:30 остаётся в дне прихода, а не
   * расползается по двум.
   */
  async dayReport(day: string): Promise<DayReport> {
    const period = this.dayPeriod(day);

    const shifts = await this.shifts.find({
      where: { workDate: day },
      order: { checkinAt: 'ASC' },
    });
    const staff = await this.staffAsOf(period.end);
    const byId = new Map(staff.map((account) => [account.id, account]));
    const exemptFromKpd = await this.accountsExemptFromKpd(staff);

    // Ключ сортировки несём рядом с записью: в самой `DayEntry` времена уже строки
    // для показа, и сортировать по «09:00» пришлось бы разбором обратно в дату.
    const written: { submittedAt: number; entry: DayEntry }[] = [];
    const withoutReport: DayWithoutReport[] = [];

    for (const shift of shifts) {
      const account = byId.get(shift.accountId);
      // Смена уволенного или отключённого сотрудника: строка о ней остаётся, но в
      // ленте живых людей ей не место — и в «не сдал» его тоже звать некуда.
      if (account === undefined) continue;

      const person: DayPerson = {
        accountId: account.id,
        fullName: account.fullName ?? account.username,
        pssiName: effectiveSubdivision(account, day),
      };
      const row = this.shiftRow(shift);
      const report = shift.report?.trim() ?? '';
      if (report === '') {
        withoutReport.push({
          ...person,
          shiftId: row.id,
          writesKpd: !exemptFromKpd.has(account.id),
          checkinTime: row.checkinTime,
          checkoutTime: row.checkoutTime,
          duration: row.duration,
          isOpen: row.isOpen,
          flags: row.flags,
          flagsTitle: row.flagsTitle,
        });
        continue;
      }

      written.push({
        // КПД пишут при уходе, поэтому «когда сдал» — это `checkoutAt`. У открытой
        // смены отчёт мог появиться только правкой администратора; такую ставим по
        // приходу, иначе она вывалилась бы из порядка совсем.
        submittedAt: (shift.checkoutAt ?? shift.checkinAt).getTime(),
        entry: {
          shiftId: row.id,
          ...person,
          checkinTime: row.checkinTime,
          checkoutTime: row.checkoutTime,
          duration: row.duration,
          isOpen: row.isOpen,
          flags: row.flags,
          flagsTitle: row.flagsTitle,
          report,
          reportFormat: shift.reportFormat,
        },
      });
    }

    const entries = written
      .sort((a, b) => a.submittedAt - b.submittedAt)
      .map((item) => item.entry);

    const marked = new Set(shifts.map((shift) => shift.accountId));
    const absent = staff
      .filter((account) => !marked.has(account.id))
      .map((account) => ({
        accountId: account.id,
        fullName: account.fullName ?? account.username,
        pssiName: effectiveSubdivision(account, day),
        linked: account.telegramChatId !== null,
      }));

    return { day: period.title, entries, withoutReport, absent };
  }

  /**
   * Дни месяца со счётчиками — навигация для ленты.
   *
   * Свежие сверху: смотрят обычно вчерашний день, а не первое число. Дни будущего не
   * отдаются — у них не «никто не отметился», у них ещё ничего не было.
   *
   * Одним запросом с группировкой, а не тридцатью: иначе открытие вкладки упирается в
   * общий Throttler на ровном месте.
   */
  async daysOfMonth(month: string): Promise<DaySlot[]> {
    const period = this.monthPeriod(month);
    const today = workDateOf(new Date());
    const staff = await this.staffAsOf(period.end);

    // Пустой штат — не повод скрывать дни: они были, просто считать по ним некого,
    // и счётчики честно нулевые. Возврат пустого списка интерфейс перевёл бы как
    // «в этом месяце не было рабочих дней», а это неправда о другом. Запрос при
    // этом не отправляется: `IN ()` Postgres не разбирает вовсе.
    const rows =
      staff.length === 0
        ? []
        : await this.countsByDay(
            period,
            staff.map((account) => account.id),
          );

    const counts = new Map(rows.map((row) => [row.date, row]));

    const slots: DaySlot[] = [];
    for (
      let cursor = new Date(period.start);
      cursor < period.end;
      cursor = new Date(cursor.getTime() + DAY_MS)
    ) {
      const date = this.dayKey(cursor);
      if (date > today) break;
      const row = counts.get(date);
      const checkins = row?.checkins ?? 0;
      // Знаменатель — сотрудники, уже заведённые к концу того дня: иначе человек,
      // добавленный вчера, числился бы прогулявшим весь месяц до своего появления.
      const expected = staff.filter(
        (account) => account.createdAt.getTime() < cursor.getTime() + DAY_MS,
      ).length;
      slots.push({
        date,
        checkins,
        reports: row?.reports ?? 0,
        absent: Math.max(0, expected - checkins),
        isWeekend: this.isWeekend(date),
      });
    }

    return slots.reverse();
  }

  /**
   * Свои дни месяца: сдан КПД, не сдан, или сотрудник не отмечался.
   *
   * Отдаются ВСЕ дни до сегодняшнего, а не только те, где есть смена. Иначе
   * пропущенный день просто не появился бы в списке, и сотрудник не узнал бы о
   * собственном пробеле, пока о нём не скажет руководитель.
   *
   * Дни будущего не отдаются: у них не «не отмечался», у них ещё ничего не было.
   */
  async ownDays(accountId: number, month: string): Promise<MyDaySlot[]> {
    const period = this.monthPeriod(month);
    const today = workDateOf(new Date());
    const lastDay = this.dayKey(new Date(period.end.getTime() - DAY_MS));

    const shifts = await this.shifts.find({
      where: {
        accountId,
        workDate: Between(this.dayKey(period.start), lastDay),
      },
      select: { workDate: true, report: true },
    });
    const byDate = new Map(shifts.map((shift) => [shift.workDate, shift]));

    const slots: MyDaySlot[] = [];
    for (
      let cursor = new Date(period.start);
      cursor < period.end;
      cursor = new Date(cursor.getTime() + DAY_MS)
    ) {
      const date = this.dayKey(cursor);
      if (date > today) break;
      const shift = byDate.get(date);
      slots.push({
        date,
        state:
          shift === undefined
            ? 'absent'
            : (shift.report?.trim() ?? '') === ''
              ? 'no_report'
              : 'reported',
        isWeekend: this.isWeekend(date),
      });
    }

    return slots.reverse();
  }

  /**
   * Своя смена за день.
   *
   * Смены нет — `shift: null` и код 200, а не 404: день без отметки это
   * нормальное состояние, а не ошибка запроса, и интерфейсу нужно отрисовать
   * объяснение, а не экран отказа.
   */
  async ownDay(accountId: number, day: string): Promise<MyDay> {
    const period = this.dayPeriod(day);
    const shift = await this.shifts.findOneBy({ accountId, workDate: day });
    if (shift === null) return { day: period.title, shift: null };

    const row = this.shiftRow(shift);
    return {
      day: period.title,
      shift: {
        checkinTime: row.checkinTime,
        checkoutTime: row.checkoutTime,
        duration: row.duration,
        isOpen: row.isOpen,
        flags: row.flags,
        flagsTitle: row.flagsTitle,
        report: row.report,
        reportFormat: row.reportFormat,
      },
    };
  }

  /**
   * Отметки и отчёты по дням месяца — одним запросом с группировкой.
   *
   * Смены отбираются по переданному штату. Без этого отметка отключённого
   * сотрудника попадала бы в делимое, а сам он в штат — нет, и число «не сдали»
   * в списке дней расходилось бы с поимённым списком в ленте.
   */
  private async countsByDay(
    period: Period,
    accountIds: number[],
  ): Promise<{ date: string; checkins: number; reports: number }[]> {
    return (
      this.shifts
        .createQueryBuilder('shift')
        // Приведение к тексту обязательно. Драйвер разбирает колонку `date` в JS-Date
        // на МЕСТНОЙ полуночи: на машине в +06 её `toISOString()` отдаёт предыдущий
        // день, а `String()` — «Thu Aug 27 2026…», и день не сопоставляется ни с чем.
        // С TO_CHAR из базы приходит готовая строка, и часовые пояса тут не участвуют.
        .select(`TO_CHAR(shift."workDate", 'YYYY-MM-DD')`, 'date')
        .addSelect('COUNT(*)::int', 'checkins')
        .addSelect(
          "COUNT(*) FILTER (WHERE COALESCE(TRIM(shift.report), '') <> '')::int",
          'reports',
        )
        .where('shift."workDate" >= :start AND shift."workDate" < :end', {
          start: this.dayKey(period.start),
          end: this.dayKey(period.end),
        })
        .andWhere('shift."accountId" IN (:...ids)', { ids: accountIds })
        .groupBy('shift."workDate"')
        .getRawMany<{ date: string; checkins: number; reports: number }>()
    );
  }

  /**
   * Действующие сотрудники на конец указанного момента.
   *
   * `createdAt` отсекает тех, кого тогда ещё не было в системе: без этого сотрудник,
   * заведённый вчера, попадал бы в «не отмечался» за каждый день месяца.
   */
  private async staffAsOf(end: Date): Promise<Account[]> {
    return this.accounts.find({
      where: { isActive: true, createdAt: LessThan(end) },
      order: { fullName: 'ASC', username: 'ASC' },
    });
  }

  /** Календарный день как `ГГГГ-ММ-ДД` из момента местной полуночи. */
  private dayKey(moment: Date): string {
    return workDateOf(moment);
  }

  private isWeekend(day: string): boolean {
    return isWeekendDay(day);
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
      reportFormat: shift.reportFormat,
      reportPlain: plainReport(shift.report, shift.reportFormat),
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

/**
 * Отчёт как обычный текст, чем бы он ни был записан.
 *
 * Битый документ отдаётся как есть: текст сотрудника важнее аккуратности вывода,
 * и по нему видно, что случилось.
 */
export function plainReport(
  report: string | null,
  format: 'text' | 'doc',
): string | null {
  if (report === null || format === 'text') return report;
  try {
    // Через `sanitizeReportDoc`, а не напрямую: он принимает `unknown` и
    // возвращает валидный документ, так что побега типа не нужно, а заодно
    // отсеивается всё, что могло осесть в базе до нынешнего белого списка.
    return reportDocText(sanitizeReportDoc(JSON.parse(report)));
  } catch {
    return report;
  }
}
