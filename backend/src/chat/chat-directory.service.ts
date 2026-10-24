import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { toLanguage, type Language } from '../common/language.constants';

/**
 * Связь логина (`user`) с карточкой (`account`) — по ключу логина, как в
 * `common/login-username.ts`: Telegram-хэндл, а без него Instagram-логин.
 * Внешнего ключа между таблицами нет, поэтому формула повторена в SQL
 * буквально, с тем же `trim` + `lower`.
 */
export const ACCOUNT_OF_USER = `lower(btrim(COALESCE(a."telegramUsername", a.username))) = u.username`;

/** Кто пишет в чат: логин плюс то, что о человеке знает его карточка. */
export interface ChatPerson {
  userId: number;
  username: string;
  accountId: number | null;
  fullName: string | null;
  cabinetId: number | null;
  language: Language;
  hasAvatar: boolean;
  telegramChatId: string | null;
}

/** Человек в кабинете — для сведений о треде. Логина может не быть. */
export interface CabinetMember {
  accountId: number;
  userId: number | null;
  fullName: string | null;
  username: string;
  position: string | null;
  cabinetId: number;
  hasAvatar: boolean;
}

interface PersonRow {
  userId: number;
  username: string;
  accountId: number | null;
  fullName: string | null;
  cabinetId: number | null;
  language: string | null;
  hasAvatar: boolean | null;
  telegramChatId: string | null;
}

// Если на один логин смотрят две карточки (Telegram-хэндл уникальным не
// объявлен), берётся та, у которой есть кабинет, а среди них — старейшая:
// выбор обязан быть одним и тем же при каждом запросе.
export const PERSON_SELECT = `
  SELECT u.id AS "userId", u.username, a.id AS "accountId", a."fullName",
         a."cabinetId", a.language, (a."avatarMime" IS NOT NULL) AS "hasAvatar",
         a."telegramChatId"
    FROM "user" u
    LEFT JOIN LATERAL (
      SELECT a.* FROM "account" a
       WHERE ${ACCOUNT_OF_USER}
       ORDER BY (a."cabinetId" IS NULL), a.id
       LIMIT 1
    ) a ON true`;

function toPerson(row: PersonRow): ChatPerson {
  return {
    userId: row.userId,
    username: row.username,
    accountId: row.accountId,
    fullName: row.fullName,
    cabinetId: row.cabinetId,
    language: toLanguage(row.language),
    hasAvatar: row.hasAvatar === true,
    telegramChatId: row.telegramChatId,
  };
}

/** Имя человека для чужих глаз: ФИО из карточки, без карточки — логин. */
export function displayNameOf(person: {
  fullName: string | null;
  username: string;
}): string {
  return person.fullName?.trim() || person.username;
}

@Injectable()
export class ChatDirectoryService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Действующий логин с карточкой; null — логина нет или он отключён. */
  async person(
    userId: number,
    manager?: EntityManager,
  ): Promise<ChatPerson | null> {
    const rows = await (manager ?? this.db).query<PersonRow[]>(
      `${PERSON_SELECT} WHERE u.id = $1 AND u."disabledAt" IS NULL`,
      [userId],
    );
    return rows.length === 0 ? null : toPerson(rows[0]);
  }

  async personByUsername(username: string): Promise<ChatPerson | null> {
    const rows = await this.db.query<PersonRow[]>(
      `${PERSON_SELECT} WHERE u.username = $1 AND u."disabledAt" IS NULL`,
      [username.trim().toLowerCase()],
    );
    return rows.length === 0 ? null : toPerson(rows[0]);
  }

  /**
   * Кто открыл Mini App: чат с ботом — это и есть Telegram-id человека.
   * Только действующая карточка и действующий логин.
   */
  async personByTelegram(telegramUserId: number): Promise<ChatPerson | null> {
    const rows = await this.db.query<{ id: number }[]>(
      `SELECT u.id FROM "account" a
         JOIN "user" u ON ${ACCOUNT_OF_USER}
        WHERE a."telegramChatId" = $1 AND a."isActive" AND u."disabledAt" IS NULL
        ORDER BY a.id
        LIMIT 1`,
      [String(telegramUserId)],
    );
    return rows.length === 0 ? null : this.person(rows[0].id);
  }

  /** id логина по ключу — в том числе отключённого (чтобы закрыть его сокеты). */
  async userIdByUsername(username: string): Promise<number | null> {
    const rows = await this.db.query<{ id: number }[]>(
      `SELECT id FROM "user" WHERE username = $1`,
      [username.trim().toLowerCase()],
    );
    return rows.length === 0 ? null : rows[0].id;
  }

  /**
   * Авторы сообщений — включая отключённых: сообщение уволенного остаётся в
   * треде, и подписано оно должно быть его именем, а не пустотой.
   */
  async people(userIds: number[]): Promise<Map<number, ChatPerson>> {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return new Map();
    const rows = await this.db.query<PersonRow[]>(
      `${PERSON_SELECT} WHERE u.id = ANY($1)`,
      [unique],
    );
    return new Map(rows.map((row) => [row.userId, toPerson(row)]));
  }

  /** Действующие логины, сидящие в этих кабинетах, — получатели уведомлений. */
  async seatedIn(cabinetIds: number[]): Promise<ChatPerson[]> {
    const rows = await this.db.query<PersonRow[]>(
      `${PERSON_SELECT} WHERE u."disabledAt" IS NULL AND a."cabinetId" = ANY($1)`,
      [cabinetIds],
    );
    return rows.map(toPerson);
  }

  /**
   * Все карточки кабинетов — и те, у кого логина нет: в сведениях о треде
   * видно, кто сидит в кабинете, даже если он ещё не заходил в систему.
   */
  async members(cabinetIds: number[]): Promise<CabinetMember[]> {
    return this.db.query<CabinetMember[]>(
      `SELECT a.id AS "accountId", u.id AS "userId", a."fullName", a.username,
              a.position, a."cabinetId", (a."avatarMime" IS NOT NULL) AS "hasAvatar"
         FROM "account" a
         LEFT JOIN "user" u ON ${ACCOUNT_OF_USER} AND u."disabledAt" IS NULL
        WHERE a."cabinetId" = ANY($1)
        ORDER BY COALESCE(a."fullName", a.username)`,
      [cabinetIds],
    );
  }
}
