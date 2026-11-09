import { Injectable } from '@nestjs/common';
import { effectiveSubdivisionSqlPositional } from '../accounts/lib/secondment.sql';
import { todayIsoInAppZone } from '../common/time.constants';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { isMailing } from '../auth/permissions';

interface RecipientRow {
  accountId: number;
  chatId: string | null;
}

interface AudienceRow {
  pushEnabled: boolean;
  accountId: number;
  chatId: string | null;
}

interface SubscriberRow {
  accountId: number;
}

export interface MailingRecipient {
  accountId: number;
  chatId: string | null;
}

/**
 * Человек, которого касается своя рассылка.
 *
 * Отдельный тип от `MailingRecipient`, потому что `chatId` здесь может быть
 * пустым: «рассылка про него» и «ему есть куда написать» — разные вопросы, и
 * второй администратору показывают отдельным числом.
 */
export interface MailingAudienceMember {
  pushEnabled?: boolean;
  accountId: number;
  chatId: string | null;
}

/**
 * Кому уходит рассылка.
 *
 * Единственное место, где этот вопрос решается. До того каждый модуль отбирал
 * получателей сам: контракты — по праву, дни рождения и напоминания — «всем
 * подряд». Семь копий разъехались бы на первой же правке, и уже разъезжались:
 * контракты помнили про отключённые логины, остальные — нет.
 *
 * Подписка берётся ТОЛЬКО из `role_permission`. Ни `isSuperuser`, ни
 * синтезированный список прав роли на неё не влияют: полный доступ — это про
 * возможности, а получать письмо или нет решает галочка, и у роли с полным
 * доступом она такая же, как у всех.
 */
@Injectable()
export class MailingRecipientsService {
  constructor(
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
  ) {}

  /**
   * Получатели рассылки.
   *
   * `restrictTo` сужает до конкретных аккаунтов — для адресных напоминаний,
   * где список уже отобран данными («не сдал взнос», «не прокомментировал»).
   * Подписка такой отбор не заменяет, а пересекается с ним: письмо уходит тому,
   * кого оно касается И чья роль подписана.
   *
   * Пустой `restrictTo` — это «никого», а не «всех»: иначе напоминание
   * отметиться ушло бы всей компании ровно в тот день, когда отметились все.
   *
   * Отключённые логины исключены: у уволенного доступ уже отобран, и письмо
   * ему — утечка внутренних данных.
   */
  async recipientsFor(
    mailing: string,
    restrictTo?: readonly number[],
  ): Promise<MailingRecipient[]> {
    if (restrictTo !== undefined && restrictTo.length === 0) return [];

    const rows = await this.query<RecipientRow>(
      'a."id" AS "accountId", a."telegramChatId"::text AS "chatId"',
      '',
      mailing,
      restrictTo,
    );

    return rows.map((row) => ({
      accountId: Number(row.accountId),
      chatId: row.chatId,
    }));
  }

  /**
   * Кто из перечисленных подписан.
   *
   * Для рассылок, у которых свой отбор по данным и своя сборка текста: список
   * кандидатов они считают сами («не отметился», «коллеги именинника»), а
   * подписка только просеивает результат. Так текст письма остаётся там же, где
   * был, а решение «слать или нет» становится общим.
   *
   * Про чат с ботом здесь не спрашивается намеренно: «роль отписана» и «человек
   * не открыл бота» — разные вещи, и вызывающий про вторую отчитывается сам.
   * Смешать их значило бы показать администратору «ни у кого нет чата с ботом»
   * там, где он сам только что снял галочку.
   */
  async subscribedIds(
    mailing: string,
    candidates: readonly number[],
  ): Promise<Set<number>> {
    if (candidates.length === 0) return new Set();

    const rows = await this.query<SubscriberRow>(
      'a."id" AS "accountId"',
      '',
      mailing,
      candidates,
    );
    return new Set(rows.map((row) => Number(row.accountId)));
  }

  /**
   * Аудитория своей рассылки: роли и подразделения, выбранные автором.
   *
   * Подписки `mail.*` здесь НЕ применяются, и это главное отличие от остальных
   * методов файла. Системная рассылка спрашивает «кому это положено»; свою
   * рассылку человек только что собрал руками, и просеять её чужими галочками
   * значило бы молча выкинуть часть выбранного списка. Соблазн переиспользовать
   * `subscribedIds` тут очевиден — не поддавайся.
   *
   * Пустые списки означают «без сужения по этому признаку». Отличать «всем» от
   * «никому» — работа вызывающего: у рассылки для этого есть `audienceKind`.
   */
  async audienceFor(filter: {
    roleCodes: readonly string[];
    subdivisions: readonly string[];
  }): Promise<MailingAudienceMember[]> {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (filter.roleCodes.length > 0) {
      params.push([...filter.roleCodes]);
      conditions.push(`AND r."code" = ANY($${params.length}::text[])`);
    }
    if (filter.subdivisions.length > 0) {
      // Подразделение фактическое: рассылка по району должна дойти до тех, кто
      // сегодня там работает, включая откомандированных.
      params.push(todayIsoInAppZone());
      const subdivision = effectiveSubdivisionSqlPositional('a', params.length);
      params.push([...filter.subdivisions]);
      conditions.push(`AND ${subdivision} = ANY($${params.length}::text[])`);
    }

    const rows = await this.accounts.query<AudienceRow[]>(
      `
      SELECT a."id" AS "accountId", a."telegramChatId"::text AS "chatId",
        EXISTS(SELECT 1 FROM push_subscription p WHERE p."userId" = u.id) AS "pushEnabled"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      JOIN "role" r ON r."code" = u."role"
      WHERE a."isActive" = true
        AND u."disabledAt" IS NULL
        ${conditions.join('\n        ')}
      `,
      params,
    );

    return rows.map((row) => ({
      accountId: Number(row.accountId),
      chatId: row.chatId,
      pushEnabled: row.pushEnabled,
    }));
  }

  private async query<Row>(
    columns: string,
    chatCondition: string,
    mailing: string,
    restrictTo: readonly number[] | undefined,
  ): Promise<Row[]> {
    // Опечатка в коде рассылки даёт пустую выборку, то есть тихое «никому»:
    // отличить её от «никто не подписан» по логам невозможно. Падаем сразу.
    if (!isMailing(mailing)) {
      throw new Error(
        `Неизвестная рассылка "${mailing}" — код должен быть в каталоге MAILINGS`,
      );
    }

    const params: unknown[] = [mailing];
    let narrowing = '';
    if (restrictTo !== undefined) {
      params.push([...restrictTo]);
      narrowing = 'AND a."id" = ANY($2::int[])';
    }

    return this.accounts.query<Row[]>(
      `
      SELECT ${columns}
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      JOIN "role" r ON r."code" = u."role"
      JOIN "role_permission" rp ON rp."roleId" = r."id" AND rp."permission" = $1
      WHERE a."isActive" = true
        AND u."disabledAt" IS NULL
        ${chatCondition}
        ${narrowing}
      `,
      params,
    );
  }
}
