import { effectiveSubdivision } from '../accounts/lib/secondment';
import { effectiveSubdivisionSql } from '../accounts/lib/secondment.sql';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { RolesService } from '../roles/roles.service';
import {
  APP_TIME_ZONE,
  timeInZone,
  todayIsoInAppZone,
} from '../common/time.constants';
import { AttendanceConfig } from './attendance.config';
import { computeCheckinFlags } from './attendance-flags';
import {
  FLAG_AUTO_CLOSED,
  FLAG_EDITED,
  FOLLOWUP_MAX_AGE_DAYS,
  FOLLOWUP_WINDOW_HOURS,
  MIN_REPORT_LENGTH,
} from './attendance.constants';
import * as texts from './attendance.texts';
import { Shift } from './entities/shift.entity';
import { ShiftScheduleService } from './shift-schedule.service';
import type { DayState } from './attendance-screen';
import { isUniqueViolation } from '../common/db.constants';
import { PhotoError, PhotoStorage, type StagedPhoto } from './photo-storage';
import {
  isEmptyReportDoc,
  reportDocText,
  sanitizeReportDoc,
} from './report-doc';
import { workDateOf } from './work-date';

export interface CheckinInput {
  account: Account;
  photo: Buffer;
  ip: string | null;
}

/**
 * Чем закончилась попытка отметить приход.
 *
 * Три отказа, а не один: `ON CONFLICT DO NOTHING` не говорит, какой из двух
 * индексов сработал, и без разбора сотрудник получал бы «смена уже открыта» и
 * на двойной тап, и на вчерашнюю незакрытую смену, и на уже отмеченный день.
 */
/**
 * Чем закончилась попытка оставить КПД. Один разбор на оба входа.
 */
export type ReportOutcome =
  // Тип варианта, а не проверка в месте использования: `closed` возвращается
  // только после успешного закрытия, и приведение `as Date` там, где текст
  // строится, было бы обещанием без опоры.
  | { kind: 'closed'; shift: Shift & { checkoutAt: Date } }
  | { kind: 'appended'; shift: Shift }
  | { kind: 'already-reported'; shift: Shift }
  | { kind: 'nothing-to-report' };

export type CheckinOutcome =
  | { kind: 'opened'; shift: Shift }
  | { kind: 'already-open'; shift: Shift }
  | { kind: 'day-marked'; shift: Shift }
  | { kind: 'unfinished-earlier'; shift: Shift };

export interface ShiftEditInput {
  checkinAt: Date;
  checkoutAt: Date | null;
  report: string | null;
}

export interface CheckoutInput {
  account: Account;
  /** Обычный текст: так приходит из Telegram — бот и Mini App разметки не дают. */
  report: string;
  /** Документ редактора: так приходит из веба. Задан — побеждает `report`. */
  doc?: unknown;
  ip: string | null;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    @InjectRepository(Shift) private readonly shifts: Repository<Shift>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly config: AttendanceConfig,
    private readonly schedules: ShiftScheduleService,
    private readonly accountsService: AccountsService,
    private readonly photos: PhotoStorage,
    private readonly roles: RolesService,
  ) {}

  /**
   * Сотрудник по идентификатору Telegram.
   *
   * `telegramChatId` — bigint, то есть в TypeORM это **строка**, а из подписи приходит
   * число. Сравнение без приведения не совпало бы никогда, и каждый сотрудник получал
   * бы «нажмите /start», уже нажав /start.
   */
  async resolveAccount(telegramUserId: number): Promise<Account> {
    const account = await this.accounts.findOne({
      where: { telegramChatId: String(telegramUserId) },
    });
    if (account === null) {
      throw new ForbiddenException(texts.NOT_LINKED);
    }
    if (!account.isActive) {
      throw new ForbiddenException(texts.DEACTIVATED);
    }
    return account;
  }

  /** Сотрудник по Telegram-id или `null`. Без исключений: боту нужно молча пройти
   *  мимо сообщения от человека, которого нет в списке. */
  async findAccountByTelegramId(
    telegramUserId: number,
  ): Promise<Account | null> {
    return this.accounts.findOne({
      where: { telegramChatId: String(telegramUserId), isActive: true },
    });
  }

  async findOpenShift(accountId: number): Promise<Shift | null> {
    return this.shifts.findOne({ where: { accountId, checkoutAt: IsNull() } });
  }

  /**
   * Открыть смену. Отметиться можно один раз в календарный день.
   *
   * Гонку решают уникальные индексы, а не проверка перед вставкой: между SELECT
   * и INSERT успевает вклиниться второй запрос от того же двойного тапа.
   * `orIgnore()` даёт `ON CONFLICT DO NOTHING`, и пустой RETURNING означает
   * «кто-то успел раньше» — но не говорит, какой индекс сработал, поэтому
   * причина выясняется отдельным чтением.
   */
  async openShift(
    input: CheckinInput,
    now = new Date(),
  ): Promise<CheckinOutcome> {
    // Начало дня берётся по подразделению, где сотрудник работает в этот день:
    // у ПССИ в разных городах свой график, и откомандированный живёт по графику
    // принимающего. Дата — та же, что уйдёт в `workDate` смены.
    const schedule = await this.schedules.effectiveFor(
      effectiveSubdivision(input.account, workDateOf(now)),
    );

    const flags = computeCheckinFlags(
      { ip: input.ip, localTime: timeInZone(now, APP_TIME_ZONE) },
      { ip: this.config.officeIp, workdayStart: schedule.workdayStart },
    );

    // `checkinAt` передаётся явно, а не берётся из дефолта БД `now()`: `workDate`
    // считает приложение, и два источника времени разошлись бы в полночь —
    // появилась бы смена, чей день прихода не совпадает с `workDate`.
    const workDate = workDateOf(now);

    // Кадр пишется под временным именем и переезжает на постоянное место только
    // после того, как строка смены создана. Обратный порядок оставлял бы на
    // диске файл, на который никто не сошлётся: при двойном тапе строку не
    // создаст уникальный индекс, а кадр остался бы навсегда.
    const staged = await this.stagePhoto(input.photo, now);

    const inserted = await this.shifts
      .createQueryBuilder()
      .insert()
      .into(Shift)
      .values({
        accountId: input.account.id,
        checkinAt: now,
        workDate,
        checkinPhoto: staged.relativePath,
        checkinIp: input.ip,
        flags,
      })
      .orIgnore()
      .returning('id')
      .execute();

    const rows = inserted.raw as { id: number }[];
    if (rows.length > 0) {
      const shift = await this.shifts.findOneByOrFail({ id: rows[0].id });
      return { kind: 'opened', shift: await this.commitPhoto(staged, shift) };
    }

    // Строку отклонил индекс — кадр этой попытки не нужен ни при одном из
    // исходов ниже: смена уже есть, и у неё свой кадр.
    await this.photos.discard(staged);

    // Вставку отклонил один из двух индексов, а какой — `DO NOTHING` не
    // сообщает. Разбираем по состоянию: смена за сегодня есть → это она;
    // сегодняшней нет → мешает открытая смена за прошлый день.
    const today = await this.shifts.findOneBy({
      accountId: input.account.id,
      workDate,
    });
    if (today !== null) {
      return {
        kind: today.checkoutAt === null ? 'already-open' : 'day-marked',
        shift: today,
      };
    }

    const earlier = await this.findOpenShift(input.account.id);
    if (earlier === null) {
      // Смену закрыли между вставкой и разбором. Гонка, а не порча данных:
      // повторная попытка пройдёт, поэтому падать здесь нельзя молча.
      throw new ConflictException(texts.NO_OPEN_SHIFT);
    }
    return { kind: 'unfinished-earlier', shift: earlier };
  }

  /**
   * Сотрудник по логину сайта — вход для веба.
   *
   * Проверки те же, что у Telegram-пути (`resolveAccount`), и это не
   * формальность: `isActive = false` меняет только флаг аккаунта и НЕ отключает
   * логин (`accounts.service.ts` — `user.disabledAt` остаётся пустым). Без этой
   * проверки сотрудник, которому закрыли отметку в Telegram, продолжал бы
   * отмечаться через сайт.
   */
  async resolveAccountByLogin(login: string): Promise<Account> {
    const account = await this.accountsService.findByLoginUsername(login);
    if (account === null) {
      throw new ForbiddenException(texts.NOT_AN_EMPLOYEE);
    }
    if (!account.isActive) {
      throw new ForbiddenException(texts.DEACTIVATED);
    }
    return account;
  }

  /**
   * Что показать сотруднику сегодня. Один источник для Telegram и для веба:
   * два независимых расчёта разъехались бы, и человек видел бы на сайте «день
   * отмечен», пока бот просит у него КПД.
   *
   * Порядок проверок — это порядок того, что человеку нужно сделать:
   *   1. смена открыта (в том числе вчерашняя) — её надо завершить;
   *   2. смена закрыта автоматически, КПД не оставлен — его ждут;
   *   3. смена за сегодня есть и закрыта — на сегодня всё;
   *   4. ничего нет — можно отмечаться.
   */
  async dayState(accountId: number, now = new Date()): Promise<DayState> {
    const open = await this.findOpenShift(accountId);
    if (open !== null) return { screen: 'open', shift: open };

    const awaiting = await this.findShiftAwaitingReport(accountId, now);
    if (awaiting !== null)
      return { screen: 'awaiting_report', shift: awaiting };

    const today = await this.shifts.findOneBy({
      accountId,
      workDate: workDateOf(now),
    });
    if (today !== null) return { screen: 'done', shift: today };

    return { screen: 'checkin', shift: null };
  }

  /**
   * Оставить КПД — одним действием для сотрудника, двумя ветками внутри.
   *
   * Смена открыта — закрываем её отчётом. Смена уже закрыта автоматически, а
   * отчёт с неё ждут — дописываем. Для человека это одно и то же «оставить
   * КПД», и решать, какая ветка нужна, обязан сервер: иначе оба входа —
   * Telegram и сайт — воспроизводили бы этот разбор у себя и разошлись бы.
   */
  async submitReport(input: CheckoutInput): Promise<ReportOutcome> {
    const open = await this.findOpenShift(input.account.id);
    if (open !== null) {
      const closed = await this.closeShift(input);
      if (closed !== null && closed.checkoutAt !== null) {
        return {
          kind: 'closed',
          shift: closed as Shift & { checkoutAt: Date },
        };
      }
      // Смену закрыли между чтением и записью — автозакрытием или вторым
      // окном. Не возвращаем отказ: отчёт человека уже набран, и терять его
      // из-за гонки нельзя. Проваливаемся в ветку дописывания ниже.
    }

    const awaiting = await this.findShiftAwaitingReport(input.account.id);
    if (awaiting === null) return { kind: 'nothing-to-report' };

    const prepared = this.prepareReport(input);

    const saved = await this.appendReport(
      awaiting.id,
      prepared.report,
      prepared.format,
    );
    // `null` — отчёт уже появился: человек ответил и боту, и в приложении.
    // Это не ошибка, он сделал ровно то, что просили.
    return saved === null
      ? { kind: 'already-reported', shift: awaiting }
      : { kind: 'appended', shift: saved };
  }

  /** Закрыть открытую смену. `null` — открытой смены не было. */
  async closeShift(input: CheckoutInput): Promise<Shift | null> {
    const prepared = this.prepareReport(input);

    // Условие `checkoutAt IS NULL` внутри UPDATE делает повторное закрытие безвредным
    // без отдельной блокировки.
    const updated = await this.shifts
      .createQueryBuilder()
      .update(Shift)
      .set({
        checkoutAt: () => 'now()',
        report: prepared.report,
        reportFormat: prepared.format,
        checkoutIp: input.ip,
      })
      .where('"accountId" = :accountId AND "checkoutAt" IS NULL', {
        accountId: input.account.id,
      })
      .returning('id')
      .execute();

    const rows = updated.raw as { id: number }[];
    if (rows.length === 0) {
      return null;
    }
    return this.shifts.findOneByOrFail({ id: rows[0].id });
  }

  /**
   * Закрыть смены, открытые дольше положенного.
   *
   * Отчёт остаётся NULL: это единственное представление «отчёта не было», по нему же
   * утренний вопрос находит смену. Повторный запуск ничего не меняет — после первого
   * прохода `checkoutAt` уже не NULL.
   */
  async autoCloseStale(now = new Date()): Promise<Shift[]> {
    // Срок у каждого подразделения свой, поэтому сначала выбираем подходящие смены по
    // графикам, а не закрываем всё одним порогом. Подразделения без графика попадают
    // под общий срок.
    const rows = await this.schedules.findAll();
    const conditions: string[] = [];
    const parameters: Record<string, unknown> = {};
    // Подразделение берётся фактическое: смена откомандированного закрывается
    // по сроку принимающего района, а не того, откуда он уехал.
    const subdivision = effectiveSubdivisionSql('account');
    rows.forEach((row, index) => {
      conditions.push(
        `(${subdivision} = :name${index} AND shift."checkinAt" < :threshold${index})`,
      );
      parameters[`name${index}`] = row.subdivision;
      parameters[`threshold${index}`] = new Date(
        now.getTime() - row.autoCloseHours * HOUR_MS,
      );
    });

    parameters.onDate = todayIsoInAppZone(now);
    const configured = rows.map((row) => row.subdivision);
    parameters.fallbackThreshold = new Date(
      now.getTime() - this.config.autoCloseHours * HOUR_MS,
    );
    if (configured.length === 0) {
      conditions.push(`shift."checkinAt" < :fallbackThreshold`);
    } else {
      conditions.push(
        `(${subdivision} NOT IN (:...configured) AND shift."checkinAt" < :fallbackThreshold)`,
      );
      parameters.configured = configured;
    }

    const stale = await this.shifts
      .createQueryBuilder('shift')
      .select('shift.id', 'id')
      .innerJoin(Account, 'account', 'account.id = shift."accountId"')
      .where('shift."checkoutAt" IS NULL')
      .andWhere(`(${conditions.join(' OR ')})`, parameters)
      .getRawMany<{ id: number }>();

    const staleIds = stale.map((row) => row.id);
    if (staleIds.length === 0) return [];

    const updated = await this.shifts
      .createQueryBuilder()
      .update(Shift)
      .set({
        checkoutAt: () => 'now()',
        flags: () => `"flags" || :autoClosedFlag::text[]`,
      })
      .where('"id" IN (:...staleIds) AND "checkoutAt" IS NULL', { staleIds })
      .setParameter('autoClosedFlag', [FLAG_AUTO_CLOSED])
      .returning('id')
      .execute();

    const ids = (updated.raw as { id: number }[]).map((row) => row.id);
    if (ids.length === 0) return [];

    this.logger.log(`Автоматически закрыто смен: ${ids.length}`);
    return this.shifts.find({ where: { id: In(ids) } });
  }

  /**
   * Правка смены администратором.
   *
   * Помечает смену флагом `edited`: исправленная смена не должна выглядеть как
   * записанная сотрудником — по этим часам считают работу, и различие обязано быть
   * видимым. Флаг ставится один раз, повторные правки его не дублируют.
   */
  async updateShift(shiftId: number, input: ShiftEditInput): Promise<Shift> {
    const shift = await this.shifts.findOne({ where: { id: shiftId } });
    if (shift === null) {
      throw new NotFoundException('Смена не найдена.');
    }

    const now = new Date();
    if (input.checkinAt.getTime() > now.getTime()) {
      throw new UnprocessableEntityException('Приход не может быть в будущем.');
    }
    if (input.checkoutAt !== null) {
      if (input.checkoutAt.getTime() > now.getTime()) {
        throw new UnprocessableEntityException('Уход не может быть в будущем.');
      }
      if (input.checkoutAt.getTime() <= input.checkinAt.getTime()) {
        throw new UnprocessableEntityException(
          'Уход должен быть позже прихода.',
        );
      }
    }

    const report = input.report === null ? null : input.report.trim();
    if (report !== null && report.length < MIN_REPORT_LENGTH) {
      throw new UnprocessableEntityException(
        texts.reportTooShort(MIN_REPORT_LENGTH),
      );
    }

    shift.checkinAt = input.checkinAt;
    // День смены едет вместе со временем прихода. Без этого правка админом
    // рассыпает главный инвариант: «Активность» показывала бы смену по новой
    // дате (она считает день из checkinAt), а `workDate` остался бы на старой —
    // и сотрудник смог бы отметить тот же день второй раз, потому что
    // уникальный индекс сравнивает именно `workDate`.
    shift.workDate = workDateOf(input.checkinAt);
    shift.checkoutAt = input.checkoutAt;
    shift.report = report === '' ? null : report;
    // Администратор правит текст, а не разметку. Не переставить формат значило
    // бы оставить строку, которая врёт о собственном содержимом: колонка
    // говорит «документ», внутри обычный текст.
    shift.reportFormat = 'text';
    shift.flags = shift.flags.includes(FLAG_EDITED)
      ? shift.flags
      : [...shift.flags, FLAG_EDITED];

    this.logger.log(`Смена ${shiftId} изменена администратором`);
    try {
      return await this.shifts.save(shift);
    } catch (cause) {
      // Перенос на день, где у сотрудника уже есть смена, отклоняет
      // `one_shift_per_day`. Ошибку Postgres человеку показывать нельзя, а
      // глушить — тем более: он должен понять, почему перенос не состоялся.
      if (isUniqueViolation(cause)) {
        throw new ConflictException(
          `У сотрудника уже есть смена за ${shift.workDate}. Перенести на этот день нельзя.`,
        );
      }
      throw cause;
    }
  }

  /**
   * Привести отчёт к тому, что ляжет в базу.
   *
   * Единственная точка, где решается формат. Из Telegram приходит обычный текст,
   * из веба — документ редактора; длина в обоих случаях меряется по ТЕКСТУ, а не
   * по объёму разметки, иначе пустой абзац прошёл бы проверку.
   */
  private prepareReport(input: { report?: string; doc?: unknown }): {
    report: string;
    format: 'text' | 'doc';
  } {
    if (input.doc !== undefined) {
      const doc = sanitizeReportDoc(input.doc);
      const text = reportDocText(doc);
      if (isEmptyReportDoc(doc) || text.length < MIN_REPORT_LENGTH) {
        throw new UnprocessableEntityException(
          texts.reportTooShort(MIN_REPORT_LENGTH),
        );
      }
      return { report: JSON.stringify(doc), format: 'doc' };
    }

    const report = (input.report ?? '').trim();
    if (report.length < MIN_REPORT_LENGTH) {
      throw new UnprocessableEntityException(
        texts.reportTooShort(MIN_REPORT_LENGTH),
      );
    }
    return { report, format: 'text' };
  }

  /**
   * Записать или переписать свой КПД за уже завершённый день.
   *
   * Только для ЗАКРЫТОЙ смены. Открытую здесь не закрываем: человек просил
   * сохранить текст, а не закончить рабочий день, и принять это решение за него
   * — худший вид услужливости. Завершение дня осталось за `submitReport`, где
   * оно и было: там оно проставляет `checkoutAt` реальным временем ухода.
   *
   * Сюда же приходит смена, закрытая ночным автозакрытием и ждущая отчёта: она
   * закрыта, закрывать нечего, остаётся написать текст.
   */
  async saveOwnReport(input: {
    account: Account;
    day: string;
    report?: string;
    doc?: unknown;
  }): Promise<Shift> {
    const prepared = this.prepareReport(input);

    const shift = await this.shifts.findOneBy({
      accountId: input.account.id,
      workDate: input.day,
    });
    if (shift === null) {
      throw new NotFoundException(texts.NO_SHIFT_THAT_DAY);
    }
    if (shift.checkoutAt === null) {
      throw new ConflictException(texts.DAY_NOT_FINISHED);
    }

    shift.report = prepared.report;
    shift.reportFormat = prepared.format;
    // Флаг `edited` не ставится: он означает «правил администратор», и вешать
    // его на самого автора значило бы врать в интерфейсе руководителя.
    return this.shifts.save(shift);
  }

  /**
   * Удаление смены: строка и кадр прихода вместе.
   *
   * Предварительное чтение нужно дважды: оно отличает «смены не было» от
   * «удалили» — без этого администратор не узнал бы, что ошибся
   * идентификатором, — и оно же даёт путь к кадру, который после `DELETE`
   * взять уже неоткуда.
   */
  async deleteShift(shiftId: number): Promise<void> {
    const shift = await this.shifts.findOne({ where: { id: shiftId } });
    if (shift === null) {
      throw new NotFoundException('Смена не найдена.');
    }

    await this.shifts.delete({ id: shiftId });
    // Строки больше нет, ссылаться на файл некому, а фотографии людей не должны
    // лежать на диске без причины. Смена без кадра — законное состояние, для неё
    // удалять нечего.
    if (shift.checkinPhoto !== null) {
      await this.photos.deleteByRelativePath(shift.checkinPhoto);
    }
    this.logger.log(`Смена ${shiftId} удалена администратором`);
  }

  /** Автозакрытая смена без отчёта — цель догоняющего ответа сотрудника. */
  async findShiftAwaitingReport(
    accountId: number,
    now = new Date(),
  ): Promise<Shift | null> {
    const notOlderThan = new Date(
      now.getTime() - FOLLOWUP_MAX_AGE_DAYS * DAY_MS,
    );

    return this.shifts
      .createQueryBuilder('shift')
      .where('shift."accountId" = :accountId', { accountId })
      .andWhere('shift."report" IS NULL')
      .andWhere(':flag = ANY(shift."flags")', { flag: FLAG_AUTO_CLOSED })
      .andWhere('shift."checkoutAt" > :notOlderThan', { notOlderThan })
      .orderBy('shift."checkoutAt"', 'DESC')
      .getOne();
  }

  /** Дописать отчёт. `null` — отчёт уже появился (второе сообщение подряд). */
  async appendReport(
    shiftId: number,
    report: string,
    reportFormat: 'text' | 'doc' = 'text',
  ): Promise<Shift | null> {
    const updated = await this.shifts
      .createQueryBuilder()
      .update(Shift)
      .set({ report, reportFormat })
      .where('"id" = :shiftId AND "report" IS NULL', { shiftId })
      .returning('id')
      .execute();

    const rows = updated.raw as { id: number }[];
    return rows.length === 0
      ? null
      : this.shifts.findOneByOrFail({ id: rows[0].id });
  }

  /**
   * Кому задать утренний вопрос. Окно узкое намеренно: без него смена без отчёта
   * порождала бы вопрос каждое утро, пока не истечёт срок приёма ответа.
   */
  async accountsAwaitingReport(now = new Date()): Promise<Account[]> {
    const since = new Date(now.getTime() - FOLLOWUP_WINDOW_HOURS * HOUR_MS);

    const query = this.accounts
      .createQueryBuilder('account')
      .innerJoin(Shift, 'shift', 'shift."accountId" = account."id"')
      .where('account."isActive" = true')
      .andWhere('account."telegramChatId" IS NOT NULL')
      .andWhere('shift."report" IS NULL')
      .andWhere(':flag = ANY(shift."flags")', { flag: FLAG_AUTO_CLOSED })
      .andWhere('shift."checkoutAt" > :since', { since });

    // Спрашивать отчёт у того, кто его не сдаёт, — способ приучить человека
    // отмахиваться от бота. Роль лежит на логине, поэтому связь идёт через ключ
    // логина: та же формула `telegramUsername ?? username`, что и при заведении.
    const exemptRoles = await this.roles.roleCodesWithoutKpd();
    if (exemptRoles.length > 0) {
      query.andWhere(
        `NOT EXISTS (
          SELECT 1 FROM "user" u
          WHERE lower(u."username") = lower(COALESCE(account."telegramUsername", account."username"))
            AND u."role" IN (:...exemptRoles)
        )`,
        { exemptRoles },
      );
    }

    return query.distinct(true).getMany();
  }

  /** Активные сотрудники со связанным Telegram и без открытой смены. */
  async accountsWithoutOpenShift(): Promise<Account[]> {
    return this.accounts
      .createQueryBuilder('account')
      .where('account."isActive" = true')
      .andWhere('account."telegramChatId" IS NOT NULL')
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM "shift" s WHERE s."accountId" = account."id" AND s."checkoutAt" IS NULL)`,
      )
      .getMany();
  }

  async accountsWithOpenShift(): Promise<Account[]> {
    return this.accounts
      .createQueryBuilder('account')
      .innerJoin(
        Shift,
        'shift',
        'shift."accountId" = account."id" AND shift."checkoutAt" IS NULL',
      )
      .where('account."isActive" = true')
      .andWhere('account."telegramChatId" IS NOT NULL')
      .getMany();
  }

  /**
   * Перенос кадра на постоянное место после того, как смена уже создана.
   *
   * Провал переноса не отменяет отметку и не превращается в ошибку для
   * сотрудника: строка зафиксирована, а второй попытки у него нет — повторную
   * отметку отобьёт `one_shift_per_day`. Ответить 500 значило бы сказать
   * «не получилось» про уже отмеченный день. Поэтому путь в колонке гасится:
   * смена без кадра — законное состояние, а ссылка на несуществующий файл —
   * нет.
   */
  private async commitPhoto(staged: StagedPhoto, shift: Shift): Promise<Shift> {
    try {
      await this.photos.commit(staged);
      return shift;
    } catch (cause) {
      this.logger.error(
        `Смена ${shift.id} создана, но кадр не сохранился: ${String(cause)}`,
      );
      await this.photos.discard(staged);
      await this.forgetPhotoPath(shift);
      return shift;
    }
  }

  /**
   * Снять ссылку на кадр, которого нет.
   *
   * Путь к несуществующему файлу хуже отсутствия пути: он утверждает, что кадр
   * есть. Провал и этой записи отметку не отменяет — день уже отмечен, сообщать
   * сотруднику об ошибке не о чем, и в логе она громкая. Панель в этом случае
   * всё равно покажет заглушку: маршрут просмотра проверяет файл на диске.
   */
  private async forgetPhotoPath(shift: Shift): Promise<void> {
    try {
      await this.shifts.update({ id: shift.id }, { checkinPhoto: null });
    } catch (cause) {
      this.logger.error(
        `Смена ${shift.id}: не удалось снять ссылку на несохранившийся кадр: ${String(cause)}`,
      );
    }
    shift.checkinPhoto = null;
  }

  private async stagePhoto(photo: Buffer, now: Date) {
    try {
      return await this.photos.stage(photo, now);
    } catch (cause) {
      if (cause instanceof PhotoError) {
        throw new BadRequestException(texts.PHOTO_REJECTED);
      }
      // Каталог пропал или диск заполнен: это не вина сотрудника и не ошибка
      // ввода, поэтому 503, а не 400.
      this.logger.error(`Не удалось записать кадр: ${String(cause)}`);
      throw new ServiceUnavailableException(texts.STORAGE_UNAVAILABLE);
    }
  }
}
