import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';

interface RecipientRow {
  accountId: number;
  chatId: string;
}

export interface MailingRecipient {
  accountId: number;
  chatId: string;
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
   * где список уже отобран данными («не отметился», «не лайкнул»). Подписка
   * такой отбор не заменяет, а пересекается с ним: письмо уходит тому, кого
   * оно касается И чья роль подписана.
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

    const params: unknown[] = [mailing];
    let narrowing = '';
    if (restrictTo !== undefined) {
      params.push([...restrictTo]);
      narrowing = `AND a."id" = ANY($2::int[])`;
    }

    const rows = await this.accounts.query<RecipientRow[]>(
      `
      SELECT a."id" AS "accountId", a."telegramChatId"::text AS "chatId"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      JOIN "role" r ON r."code" = u."role"
      JOIN "role_permission" rp ON rp."roleId" = r."id" AND rp."permission" = $1
      WHERE a."telegramChatId" IS NOT NULL
        AND a."isActive" = true
        AND u."disabledAt" IS NULL
        ${narrowing}
      `,
      params,
    );

    return rows.map((row) => ({
      accountId: Number(row.accountId),
      chatId: row.chatId,
    }));
  }

  /** Подписана ли роль этого аккаунта — для рассылок, шлющих по одному. */
  async isSubscribed(mailing: string, accountId: number): Promise<boolean> {
    const rows = await this.recipientsFor(mailing, [accountId]);
    return rows.length > 0;
  }
}
