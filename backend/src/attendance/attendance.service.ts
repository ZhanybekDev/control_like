import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { APP_TIME_ZONE, timeInZone } from '../common/time.constants';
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
import { PhotoError, PhotoStorage } from './photo-storage';
import { ShiftScheduleService } from './shift-schedule.service';

export interface CheckinInput {
  account: Account;
  photo: Buffer;
  ip: string | null;
}

export interface ShiftEditInput {
  checkinAt: Date;
  checkoutAt: Date | null;
  report: string | null;
}

export interface CheckoutInput {
  account: Account;
  report: string;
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
    private readonly photos: PhotoStorage,
    private readonly config: AttendanceConfig,
    private readonly schedules: ShiftScheduleService,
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
   * Открыть смену. Возвращает `null`, если она уже открыта.
   *
   * Гонку решает частичный уникальный индекс, а не проверка перед вставкой: между
   * SELECT и INSERT успевает вклиниться второй запрос от того же двойного тапа.
   * `orIgnore()` даёт `ON CONFLICT DO NOTHING`, и пустой RETURNING — это и есть
   * «кто-то успел раньше».
   */
  async openShift(
    input: CheckinInput,
    now = new Date(),
  ): Promise<Shift | null> {
    // Начало дня берётся по подразделению сотрудника: у ПССИ в разных городах свой график.
    const schedule = await this.schedules.effectiveFor(input.account.pssiName);

    const flags = computeCheckinFlags(
      { ip: input.ip, localTime: timeInZone(now, APP_TIME_ZONE) },
      { ip: this.config.officeIp, workdayStart: schedule.workdayStart },
    );

    const staged = await this.stagePhoto(input.photo, now);

    const inserted = await this.shifts
      .createQueryBuilder()
      .insert()
      .into(Shift)
      .values({
        accountId: input.account.id,
        checkinPhoto: staged.relativePath,
        checkinIp: input.ip,
        flags,
      })
      .orIgnore()
      .returning('id')
      .execute();

    const rows = inserted.raw as { id: number }[];
    if (rows.length === 0) {
      await this.photos.discard(staged);
      return null;
    }

    await this.photos.commit(staged);
    return this.shifts.findOneByOrFail({ id: rows[0].id });
  }

  /** Закрыть открытую смену. `null` — открытой смены не было. */
  async closeShift(input: CheckoutInput): Promise<Shift | null> {
    const report = input.report.trim();
    if (report.length < MIN_REPORT_LENGTH) {
      throw new UnprocessableEntityException(
        texts.reportTooShort(MIN_REPORT_LENGTH),
      );
    }

    // Условие `checkoutAt IS NULL` внутри UPDATE делает повторное закрытие безвредным
    // без отдельной блокировки.
    const updated = await this.shifts
      .createQueryBuilder()
      .update(Shift)
      .set({
        checkoutAt: () => 'now()',
        report,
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
    rows.forEach((row, index) => {
      conditions.push(
        `(account."pssiName" = :name${index} AND shift."checkinAt" < :threshold${index})`,
      );
      parameters[`name${index}`] = row.subdivision;
      parameters[`threshold${index}`] = new Date(
        now.getTime() - row.autoCloseHours * HOUR_MS,
      );
    });

    const configured = rows.map((row) => row.subdivision);
    parameters.fallbackThreshold = new Date(
      now.getTime() - this.config.autoCloseHours * HOUR_MS,
    );
    if (configured.length === 0) {
      conditions.push(`shift."checkinAt" < :fallbackThreshold`);
    } else {
      conditions.push(
        `(account."pssiName" NOT IN (:...configured) AND shift."checkinAt" < :fallbackThreshold)`,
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
    shift.checkoutAt = input.checkoutAt;
    shift.report = report === '' ? null : report;
    shift.flags = shift.flags.includes(FLAG_EDITED)
      ? shift.flags
      : [...shift.flags, FLAG_EDITED];

    this.logger.log(`Смена ${shiftId} изменена администратором`);
    return this.shifts.save(shift);
  }

  /**
   * Удаление смены вместе с кадром.
   *
   * Кадр удаляется тоже: строки больше нет, ссылаться на файл некому, а фотографии
   * людей не должны лежать на диске без причины. Неудача удаления файла не отменяет
   * удаление записи — иначе смену нельзя было бы убрать вовсе.
   */
  async deleteShift(shiftId: number): Promise<void> {
    const shift = await this.shifts.findOne({ where: { id: shiftId } });
    if (shift === null) {
      throw new NotFoundException('Смена не найдена.');
    }

    await this.shifts.delete({ id: shiftId });
    await this.photos.deleteByRelativePath(shift.checkinPhoto);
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
  async appendReport(shiftId: number, report: string): Promise<Shift | null> {
    const updated = await this.shifts
      .createQueryBuilder()
      .update(Shift)
      .set({ report })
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

    return this.accounts
      .createQueryBuilder('account')
      .innerJoin(Shift, 'shift', 'shift."accountId" = account."id"')
      .where('account."isActive" = true')
      .andWhere('account."telegramChatId" IS NOT NULL')
      .andWhere('shift."report" IS NULL')
      .andWhere(':flag = ANY(shift."flags")', { flag: FLAG_AUTO_CLOSED })
      .andWhere('shift."checkoutAt" > :since', { since })
      .distinct(true)
      .getMany();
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

  private async stagePhoto(photo: Buffer, now: Date) {
    try {
      return await this.photos.stage(photo, now);
    } catch (cause) {
      if (cause instanceof PhotoError) {
        throw new BadRequestException(texts.PHOTO_REJECTED);
      }
      // Каталог пропал или диск заполнен: это не вина сотрудника и не его ошибка ввода.
      this.logger.error(`Не удалось записать кадр: ${String(cause)}`);
      throw new ServiceUnavailableException(texts.STORAGE_UNAVAILABLE);
    }
  }
}
