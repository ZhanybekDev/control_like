import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { RolesService } from '../roles/roles.service';
import { isBailiff } from '../video-reports/bailiff';
import {
  earlierReportOf,
  withEarlierReport,
} from '../video-reports/video-summary';
import { MIN_REPORT_LENGTH } from './kpd.constants';
import * as texts from './kpd.texts';
import { DailyReport } from './entities/daily-report.entity';
import { plainReport } from './kpd-activity.service';
import {
  isEmptyReportDoc,
  reportDocText,
  sanitizeReportDoc,
} from './report-doc';
import { workDateOf } from './work-date';

export interface SaveReportInput {
  account: Account;
  /** День в формате `ГГГГ-ММ-ДД`. По умолчанию — сегодняшний. */
  day?: string;
  /** Обычный текст: так приходит из Telegram — бот и Mini App разметки не дают. */
  report?: string;
  /** Документ редактора: так приходит из веба. Задан — побеждает `report`. */
  doc?: unknown;
}

export interface VideoSummaryInput {
  accountId: number;
  /** День старта записи, `ГГГГ-ММ-ДД`. */
  day: string;
  /** Сводка всех видео этого дня. */
  summary: string;
  /**
   * Это первое видео дня. Строка КПД, которая уже есть к этому моменту, —
   * текст, написанный человеком до видео: он сохраняется под сводкой.
   */
  firstVideoOfDay: boolean;
}

@Injectable()
export class KpdService {
  constructor(
    @InjectRepository(DailyReport)
    private readonly reports: Repository<DailyReport>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    private readonly accountsService: AccountsService,
    private readonly roles: RolesService,
  ) {}

  /**
   * Сотрудник по Telegram-id или `null`. Без исключений: боту нужно молча
   * пройти мимо сообщения от человека, которого нет в списке.
   */
  async findAccountByTelegramId(
    telegramUserId: number,
  ): Promise<Account | null> {
    return this.accounts.findOne({
      where: { telegramChatId: String(telegramUserId), isActive: true },
    });
  }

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

  /** КПД сотрудника за день, или `null`, если за этот день он не написан. */
  async findReport(
    accountId: number,
    day: string,
  ): Promise<DailyReport | null> {
    return this.reports.findOneBy({ accountId, workDate: day });
  }

  /**
   * Записать или переписать свой КПД.
   *
   * Один метод на все входы — сайт, Mini App и ответ боту: три места, решающие
   * «создать или обновить» самостоятельно, разошлись бы на первой же правке.
   *
   * Вставка с `ON CONFLICT DO UPDATE`, а не чтение с последующей записью: между
   * SELECT и INSERT успевает вклиниться второй запрос от того же двойного
   * нажатия, и уникальный индекс `one_report_per_day` отдал бы ошибку вместо
   * сохранения.
   */
  async saveReport(input: SaveReportInput): Promise<DailyReport> {
    // Судисполнитель сдаёт КПД видео с выездов — на всех входах сразу: сайт,
    // Mini App и ответ боту приходят сюда.
    if (isBailiff(input.account)) {
      throw new UnprocessableEntityException(texts.VIDEO_ONLY);
    }
    const prepared = this.prepareReport(input);
    const day = input.day ?? workDateOf(new Date());
    this.assertNotFuture(day);

    await this.reports
      .createQueryBuilder()
      .insert()
      .into(DailyReport)
      .values({
        accountId: input.account.id,
        workDate: day,
        report: prepared.report,
        reportFormat: prepared.format,
      })
      .orUpdate(['report', 'reportFormat'], ['accountId', 'workDate'])
      .execute();

    // Читаем то, что легло в базу, а не собираем ответ из входа: при обновлении
    // RETURNING отдал бы строку без полей, которых во вставке не было.
    return this.reports.findOneByOrFail({
      accountId: input.account.id,
      workDate: day,
    });
  }

  /**
   * Правка КПД администратором.
   *
   * Отдельно от `saveReport`, потому что оставляет пометку: руководитель должен
   * отличать свою правку от авторского текста, а автор — видеть, что его день
   * переписали.
   */
  async updateReport(
    reportId: number,
    input: { report?: string; doc?: unknown },
  ): Promise<DailyReport> {
    const existing = await this.reports.findOneBy({ id: reportId });
    if (existing === null) {
      throw new NotFoundException(texts.NO_REPORT_THAT_DAY);
    }
    await this.assertNoVideoThatDay(existing);

    const prepared = this.prepareReport(input);
    existing.report = prepared.report;
    existing.reportFormat = prepared.format;
    existing.editedByAdmin = true;
    return this.reports.save(existing);
  }

  async deleteReport(reportId: number): Promise<void> {
    const existing = await this.reports.findOneBy({ id: reportId });
    if (existing === null) {
      throw new NotFoundException(texts.NO_REPORT_THAT_DAY);
    }
    await this.assertNoVideoThatDay(existing);
    const result = await this.reports.delete({ id: reportId });
    if (result.affected === 0) {
      throw new NotFoundException(texts.NO_REPORT_THAT_DAY);
    }
  }

  /**
   * Сводка видеоотчётов судисполнителя как его КПД за день.
   *
   * Пишется в транзакции загрузки видео (`manager`): видео и сводка либо
   * легли вместе, либо не легли оба. Строка в `daily_report` — это и есть
   * «КПД сдан» для ленты, списка «не сдали» и напоминаний, поэтому они
   * работают с видео без правок.
   *
   * Текстовый КПД, написанный в этот день до первого видео, не затирается:
   * на первом видео он уходит под сводку, на следующих — переносится из
   * прежней сводки.
   */
  async upsertVideoSummary(
    manager: EntityManager,
    input: VideoSummaryInput,
  ): Promise<void> {
    const existing = await manager.findOneBy(DailyReport, {
      accountId: input.accountId,
      workDate: input.day,
    });
    let earlier: string | null = null;
    if (existing !== null) {
      earlier = input.firstVideoOfDay
        ? plainReport(existing.report, existing.reportFormat)
        : earlierReportOf(existing.report);
    }
    // Пометка «правил администратор» относится к перенесённому тексту: правка
    // руководителя не должна выдаваться за авторский текст и под сводкой.
    const editedByAdmin = earlier !== null && existing?.editedByAdmin === true;

    await manager
      .createQueryBuilder()
      .insert()
      .into(DailyReport)
      .values({
        accountId: input.accountId,
        workDate: input.day,
        report: withEarlierReport(input.summary, earlier),
        reportFormat: 'text',
        editedByAdmin,
      })
      .orUpdate(
        ['report', 'reportFormat', 'editedByAdmin'],
        ['accountId', 'workDate'],
      )
      .execute();
  }

  /**
   * Все живые привязки Telegram — для рассылки кнопки меню.
   *
   * Кнопка меню хранится на стороне Telegram и переживает деплой: сменился
   * адрес Mini App — у сотрудника всё равно останется прежний, пока он сам не
   * напишет боту. Поэтому её раскатывают всем разом, и списка «кому сегодня
   * надо» здесь мало: кнопка нужна и тому, кто КПД уже написал.
   */
  async linkedTelegramChats(): Promise<
    { chatId: string; language: string | null }[]
  > {
    const accounts = await this.accounts.find({
      where: { isActive: true, telegramChatId: Not(IsNull()) },
      select: { telegramChatId: true, language: true },
    });
    return accounts.map((account) => ({
      chatId: account.telegramChatId as string,
      language: account.language,
    }));
  }

  /**
   * Кому напомнить про КПД: активные, со связанным Telegram, сегодня не
   * написавшие и обязанные писать по своей роли.
   *
   * Отбор целиком в базе: выбирать всех и просеивать в памяти значило бы тащить
   * весь штат ради полутора десятков адресатов.
   */
  async accountsWithoutReportToday(now = new Date()): Promise<Account[]> {
    const today = workDateOf(now);

    const query = this.accounts
      .createQueryBuilder('account')
      .where('account."isActive" = true')
      .andWhere(
        `NOT EXISTS (
          SELECT 1 FROM "daily_report" r
          WHERE r."accountId" = account."id" AND r."workDate" = :today
        )`,
        { today },
      );

    // Спрашивать КПД у того, кто его не сдаёт, — способ приучить человека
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

    return query.getMany();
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
   * Текст дня с видео — производная от видео: правку администратора затёр бы
   * следующий ролик, а удаление показало бы день несданным при снятых
   * выездах. Старые текстовые КПД (дни без видео) правятся как раньше.
   *
   * Сырой запрос, а не сущность видео: модулю КПД незачем знать её устройство.
   */
  private async assertNoVideoThatDay(report: DailyReport): Promise<void> {
    const rows: { found: boolean }[] = await this.reports.query(
      `SELECT EXISTS (
        SELECT 1 FROM "video_report"
        WHERE "accountId" = $1 AND "workDate" = $2
      ) AS "found"`,
      [report.accountId, report.workDate],
    );
    if (rows[0]?.found === true) {
      throw new UnprocessableEntityException(texts.VIDEO_ONLY);
    }
  }

  /**
   * КПД за завтра описывать нечего.
   *
   * Проверка здесь, а не в DTO: день приходит и из веба, и из бота, и «сегодня»
   * зависит от зоны приложения, о которой валидатор не знает.
   */
  private assertNotFuture(day: string): void {
    if (day > workDateOf(new Date())) {
      throw new UnprocessableEntityException(texts.FUTURE_DAY);
    }
  }
}
