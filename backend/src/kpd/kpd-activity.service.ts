import { BadRequestException, Injectable } from '@nestjs/common';
import { effectiveSubdivision } from '../accounts/lib/secondment';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, LessThan, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { User } from '../users/entities/user.entity';
import { RolesService } from '../roles/roles.service';
import { loginUsernameOf } from '../common/login-username';
import { APP_TIME_ZONE } from '../common/time.constants';
import { isBailiff } from '../video-reports/bailiff';
import { DailyReport } from './entities/daily-report.entity';
import { reportDocText, sanitizeReportDoc } from './report-doc';
import { isWeekendDay, workDateOf } from './work-date';

const TASK_STATUS_ACCEPTED = 'Принято';

export interface ActivityRow extends DayPerson {
  /**
   * Привязан ли Telegram. Без него сотрудник физически не может отметиться, поэтому
   * «не записал» и «не подключён» — разные состояния: за первым идут, второе решается
   * подключением, а не разговором с человеком.
   */
  linked: boolean;
  /** Дней с написанным КПД за месяц — единственная мера рабочего дня. */
  reports: number;
  tasksAccepted: number;
  tasksTotal: number;
  proposals: number;
}

export interface ReportRow {
  id: number;
  date: string;
  report: string;
  reportFormat: 'text' | 'doc';
  /** Правил администратор: руководителю видно, что текст не авторский. */
  editedByAdmin: boolean;
  /**
   * Отчёт без разметки — для формы правки администратором.
   *
   * Администратор правит ТЕКСТ: форматирование это дело автора. Показать ему
   * сам документ значило бы предложить редактировать JSON руками.
   */
  reportPlain: string;
}

/** Запись ленты: сданный КПД вместе с обстоятельствами дня. */
export interface DayEntry extends DayPerson {
  reportId: number;
  report: string;
  reportFormat: 'text' | 'doc';
  editedByAdmin: boolean;
}

export interface DayPerson {
  accountId: number;
  fullName: string;
  /** Фактическое подразделение на дату/конец периода — прежний контракт API. */
  pssiName: string;
  /** Родное подразделение; командировка не меняет штатную принадлежность. */
  homePssiName: string;
  /** Место командировки в выбранный день или за выбранный месяц. */
  secondedTo: string | null;
}

export interface DayReport {
  day: string;
  /** Кто написал КПД за этот день, по алфавиту: сдавать «раньше» больше нечего. */
  entries: DayEntry[];
  /**
   * Кто обязан сдавать КПД и за этот день его не сдал. Освобождённых по роли
   * здесь нет вовсе — решение владельца (30.09): их молчание не недоработка, и
   * в списке недоработок им не место. `linked` отделяет дисциплину от техники:
   * без привязанного Telegram человек не получит и напоминания.
   */
  missing: (DayPerson & { linked: boolean })[];
}

export interface DaySlot {
  date: string;
  reports: number;
  /** Сколько обязанных людей КПД за этот день не написали. */
  missing: number;
  /** Суббота или воскресенье: иначе «не отметились сорок человек» читается как авария. */
  isWeekend: boolean;
}

/** Состояние своего дня глазами сотрудника: КПД либо есть, либо нет. */
export type MyDayState = 'reported' | 'missing';

export interface MyDaySlot {
  date: string;
  state: MyDayState;
  isWeekend: boolean;
}

/**
 * Свой КПД за день.
 *
 * Ни `accountId`, ни имени: сотрудник смотрит себя, и напоминать ему, кто он,
 * незачем. Отсутствие этих полей — не экономия, а граница: в личный ответ
 * нечего подставить о ком-то другом.
 */
export interface MyDay {
  day: string;
  report: string | null;
  reportFormat: 'text' | 'doc';
  editedByAdmin: boolean;
  /**
   * Чем сотрудник сдаёт КПД: текстом или видеоотчётами о выездах
   * (судисполнитель). Интерфейс по нему выбирает форму или карточку видео.
   */
  mode: MyDayMode;
}

export type MyDayMode = 'text' | 'video';

export interface EmployeeCard {
  accountId: number;
  fullName: string;
  month: string;
  reports: ReportRow[];
  tasks: { id: number; title: string; status: string; createdAt: string }[];
  proposals: {
    id: number;
    description: string;
    status: string;
    createdAt: string;
  }[];
}

interface Period {
  /** Момент начала — для задач и предложений, у них время в `createdAt`. */
  start: Date;
  end: Date;
  /** Первый и последний календарные дни — для КПД, у него колонка `date`. */
  firstDay: string;
  lastDay: string;
  title: string;
}

// Шаг обхода дней месяца. Зона приложения без перехода на летнее время, поэтому
// сутки ровные; `localMidnight` всё равно берёт смещение у самой зоны.
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class KpdActivityService {
  constructor(
    @InjectRepository(DailyReport)
    private readonly reports: Repository<DailyReport>,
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

    const reportStats = await this.reportStats(period);
    const taskStats = await this.taskStats(period);
    const proposalStats = await this.proposalStats(period);
    const today = workDateOf(new Date());
    const lastDay = period.lastDay < today ? period.lastDay : today;

    const rows = accounts.map((account) => {
      const tasks = taskStats.get(account.id);
      return {
        ...this.personOf(account, period.firstDay, lastDay),
        linked: account.telegramChatId !== null,
        reports: reportStats.get(account.id) ?? 0,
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

    // Период отбирает база: выбирать всю историю сотрудника ради одного месяца
    // — линейный рост на каждое открытие карточки.
    const inPeriod = await this.reports.find({
      where: {
        accountId,
        workDate: Between(period.firstDay, period.lastDay),
      },
      order: { workDate: 'ASC' },
    });

    const tasks = await this.rawTasks(accountId, period);
    const proposals = await this.rawProposals(accountId, period);

    return {
      accountId,
      fullName: account.fullName ?? account.username,
      month: period.title,
      reports: inPeriod.map((report) => this.reportRow(report)),
      tasks,
      proposals,
    };
  }

  /**
   * Что команда написала за день и от кого КПД нет.
   *
   * День отбирается по колонке `workDate`: это календарный день, за который
   * написан отчёт, и он не обязан совпадать с днём, когда его написали —
   * дописать за прошедшее можно в любой момент.
   */
  async dayReport(day: string): Promise<DayReport> {
    const period = this.dayPeriod(day);

    const reports = await this.reports.find({
      where: { workDate: day },
      order: { id: 'ASC' },
    });
    const staff = await this.staffAsOf(period.end);
    const byId = new Map(staff.map((account) => [account.id, account]));
    const exemptFromKpd = await this.accountsExemptFromKpd(staff);

    const entries: DayEntry[] = [];
    for (const report of reports) {
      const account = byId.get(report.accountId);
      // КПД уволенного или отключённого сотрудника: строка остаётся, но в ленте
      // живых людей ей не место — и в «не написал» его звать некуда.
      if (account === undefined) continue;

      entries.push({
        reportId: report.id,
        ...this.personOf(account, day, day),
        report: report.report,
        reportFormat: report.reportFormat,
        editedByAdmin: report.editedByAdmin,
      });
    }

    // По алфавиту, а не по времени сдачи: времени больше нет, а искать человека
    // глазами в списке из полусотни карточек иначе нечем.
    entries.sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru'));

    const wrote = new Set(reports.map((report) => report.accountId));
    const missing = staff
      .filter(
        (account) => !wrote.has(account.id) && !exemptFromKpd.has(account.id),
      )
      .map((account) => ({
        ...this.personOf(account, day, day),
        linked: account.telegramChatId !== null,
      }));

    return { day: period.title, entries, missing };
  }

  private personOf(
    account: Account,
    firstDay: string,
    lastDay: string,
  ): DayPerson {
    const { secondedTo, secondedFrom, secondedUntil } = account;
    // В месяце достаточно пересечения сроков: перевод, завершившийся в середине
    // месяца, не должен исчезать из отчёта принимающего подразделения.
    const seconded =
      firstDay <= lastDay &&
      secondedTo != null &&
      secondedFrom != null &&
      secondedFrom <= lastDay &&
      (secondedUntil == null ||
        (secondedUntil >= firstDay && secondedUntil >= secondedFrom));

    return {
      accountId: account.id,
      fullName: account.fullName ?? account.username,
      pssiName: effectiveSubdivision(account, lastDay),
      homePssiName: account.pssiName,
      secondedTo: seconded ? secondedTo : null,
    };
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
    // От роли водителя КПД не ждут: держать его в знаменателе значило бы каждый
    // день показывать недостачу, которой нет.
    const exemptFromKpd = await this.accountsExemptFromKpd(staff);
    const obliged = staff.filter((account) => !exemptFromKpd.has(account.id));

    // Пустой штат — не повод скрывать дни: они были, просто считать по ним некого,
    // и счётчики честно нулевые. Возврат пустого списка интерфейс перевёл бы как
    // «в этом месяце не было рабочих дней», а это неправда о другом.
    //
    // Два счёта: сколько КПД написано за день (включая тех, кто писать не
    // обязан, — отчёт есть отчёт) и сколько из них от обязанных. Недостача
    // считается только по вторым, иначе отчёт замдиректора «закрывал» бы
    // чужой пропуск и счётчик у дня расходился бы со списком «КПД нет».
    const [rows, obligedRows] = await Promise.all([
      this.countsByDay(
        period,
        staff.map((account) => account.id),
      ),
      this.countsByDay(
        period,
        obliged.map((account) => account.id),
      ),
    ]);

    const counts = new Map(rows.map((row) => [row.date, row.reports]));
    const obligedCounts = new Map(
      obligedRows.map((row) => [row.date, row.reports]),
    );

    const slots: DaySlot[] = [];
    for (
      let cursor = new Date(period.start);
      cursor < period.end;
      cursor = new Date(cursor.getTime() + DAY_MS)
    ) {
      const date = this.dayKey(cursor);
      if (date > today) break;
      const reports = counts.get(date) ?? 0;
      // Знаменатель — сотрудники, уже заведённые к концу того дня: иначе человек,
      // добавленный вчера, числился бы прогулявшим весь месяц до своего появления.
      const expected = obliged.filter(
        (account) => account.createdAt.getTime() < cursor.getTime() + DAY_MS,
      ).length;
      slots.push({
        date,
        reports,
        missing: Math.max(0, expected - (obligedCounts.get(date) ?? 0)),
        isWeekend: this.isWeekend(date),
      });
    }

    return slots.reverse();
  }

  /**
   * Свои дни месяца: КПД написан или нет.
   *
   * Отдаются ВСЕ дни до сегодняшнего, а не только те, где есть запись. Иначе
   * пропущенный день просто не появился бы в списке, и сотрудник не узнал бы о
   * собственном пробеле, пока о нём не скажет руководитель.
   *
   * Дни будущего не отдаются: за них ещё нечего писать.
   */
  async ownDays(accountId: number, month: string): Promise<MyDaySlot[]> {
    const period = this.monthPeriod(month);
    const today = workDateOf(new Date());

    const written = await this.reports.find({
      where: {
        accountId,
        workDate: Between(period.firstDay, period.lastDay),
      },
      select: { workDate: true },
    });
    const dates = new Set(written.map((report) => report.workDate));

    const slots: MyDaySlot[] = [];
    for (
      let cursor = new Date(period.start);
      cursor < period.end;
      cursor = new Date(cursor.getTime() + DAY_MS)
    ) {
      const date = this.dayKey(cursor);
      if (date > today) break;
      slots.push({
        date,
        state: dates.has(date) ? 'reported' : 'missing',
        isWeekend: this.isWeekend(date),
      });
    }

    return slots.reverse();
  }

  /**
   * Свой КПД за день.
   *
   * Записи нет — `report: null` и код 200, а не 404: день без КПД это
   * нормальное состояние, а не ошибка запроса, и интерфейсу нужно отрисовать
   * форму, а не экран отказа.
   */
  async ownDay(
    account: Pick<Account, 'id' | 'position'>,
    day: string,
  ): Promise<MyDay> {
    const period = this.dayPeriod(day);
    const report = await this.reports.findOneBy({
      accountId: account.id,
      workDate: day,
    });

    return {
      day: period.title,
      report: report?.report ?? null,
      reportFormat: report?.reportFormat ?? 'text',
      editedByAdmin: report?.editedByAdmin ?? false,
      mode: isBailiff(account) ? 'video' : 'text',
    };
  }

  /**
   * Написанные КПД по дням месяца — одним запросом с группировкой.
   *
   * Отбор по переданному штату. Без этого отчёт отключённого сотрудника попадал
   * бы в счётчик, а сам он в штат — нет, и число в списке дней расходилось бы с
   * поимённым списком в ленте.
   */
  private async countsByDay(
    period: Period,
    accountIds: number[],
  ): Promise<{ date: string; reports: number }[]> {
    // `IN ()` Postgres не разбирает вовсе: пустой круг людей — нулевые счётчики.
    if (accountIds.length === 0) return [];
    return (
      this.reports
        .createQueryBuilder('report')
        // Приведение к тексту обязательно. Драйвер разбирает колонку `date` в
        // JS-Date на МЕСТНОЙ полуночи: на машине в +06 её `toISOString()` отдаёт
        // предыдущий день. С TO_CHAR из базы приходит готовая строка, и часовые
        // пояса тут не участвуют.
        .select(`TO_CHAR(report."workDate", 'YYYY-MM-DD')`, 'date')
        .addSelect('COUNT(*)::int', 'reports')
        .where('report."workDate" >= :start AND report."workDate" <= :end', {
          start: period.firstDay,
          end: period.lastDay,
        })
        .andWhere('report."accountId" IN (:...ids)', { ids: accountIds })
        .groupBy('report."workDate"')
        .getRawMany<{ date: string; reports: number }>()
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
  async reportRowOf(reportId: number): Promise<ReportRow> {
    return this.reportRow(await this.reports.findOneByOrFail({ id: reportId }));
  }

  /**
   * Сколько дней с КПД у каждого за период.
   *
   * Группировкой в базе, а не обходом сотрудников: иначе на полусотне человек
   * это полсотни запросов на открытие страницы, и она упирается в Throttler.
   */
  private async reportStats(period: Period): Promise<Map<number, number>> {
    const rows = await this.reports
      .createQueryBuilder('report')
      .select('report."accountId"', 'accountId')
      .addSelect('count(*)::int', 'reports')
      .where('report."workDate" >= :start AND report."workDate" <= :end', {
        start: period.firstDay,
        end: period.lastDay,
      })
      .groupBy('report."accountId"')
      .getRawMany<{ accountId: number; reports: number }>();

    return new Map(rows.map((row) => [row.accountId, row.reports]));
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
  private reportRow(report: DailyReport): ReportRow {
    return {
      id: report.id,
      date: report.workDate,
      report: report.report,
      reportFormat: report.reportFormat,
      editedByAdmin: report.editedByAdmin,
      reportPlain: plainReport(report.report, report.reportFormat),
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
    const start = this.localMidnight(year, monthNumber, 1);
    const end =
      monthNumber === 12
        ? this.localMidnight(year + 1, 1, 1)
        : this.localMidnight(year, monthNumber + 1, 1);
    return {
      start,
      end,
      firstDay: this.dayKey(start),
      lastDay: this.dayKey(new Date(end.getTime() - DAY_MS)),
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
      end: new Date(start.getTime() + DAY_MS),
      firstDay: day,
      lastDay: day,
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
export function plainReport(report: string, format: 'text' | 'doc'): string {
  if (format === 'text') return report;
  try {
    // Через `sanitizeReportDoc`, а не напрямую: он принимает `unknown` и
    // возвращает валидный документ, так что побега типа не нужно, а заодно
    // отсеивается всё, что могло осесть в базе до нынешнего белого списка.
    return reportDocText(sanitizeReportDoc(JSON.parse(report)));
  } catch {
    return report;
  }
}
