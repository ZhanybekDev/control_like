import { ACCOUNT_OF_USER } from '../chat/chat-directory.service';

/**
 * Получатели уведомления: действующие карточки с одной из его должностей и
 * все, кто уже принял (даже если с тех пор сменил должность или уволен —
 * отметка была, отчёт её не теряет).
 */
const RECIPIENTS = `
  recipients AS (
    SELECT a."id" AS "accountId", a."fullName", a."position", a."pssiName",
      a."phone", ack."ackedAt"
    FROM "account" a
    LEFT JOIN "mandatory_notice_ack" ack
      ON ack."accountId" = a."id" AND ack."noticeId" = n."id"
    WHERE (a."isActive" AND a."position" = ANY(n."positions"))
       OR ack."id" IS NOT NULL
  )
`;

/** Все уведомления с числом получателей и принявших — список для админа. */
export const NOTICES_SQL = `
  SELECT n."id", n."title", n."body", n."linkUrl", n."positions",
    n."createdAt", n."archivedAt", u."username" AS "createdBy",
    stats."total", stats."acked"
  FROM "mandatory_notice" n
  LEFT JOIN "user" u ON u."id" = n."createdById"
  CROSS JOIN LATERAL (
    WITH ${RECIPIENTS}
    SELECT count(*)::int AS "total",
      count(*) FILTER (WHERE "ackedAt" IS NOT NULL)::int AS "acked"
    FROM recipients
  ) stats
  ORDER BY n."createdAt" DESC, n."id" DESC
`;

/** Получатели одного уведомления — кто принял и кто нет. */
export const NOTICE_RECIPIENTS_SQL = `
  SELECT r.* FROM "mandatory_notice" n
  CROSS JOIN LATERAL (
    WITH ${RECIPIENTS}
    SELECT * FROM recipients
  ) r
  WHERE n."id" = $1
  ORDER BY r."ackedAt" IS NULL DESC, r."fullName" ASC NULLS LAST, r."accountId"
`;

/** Карточка, за которой стоит логин сессии. */
export const ACCOUNT_OF_SESSION_SQL = `
  SELECT a."id", a."position" FROM "account" a
  JOIN "user" u ON ${ACCOUNT_OF_USER}
  WHERE u."id" = $1 AND a."isActive"
  LIMIT 1
`;

/**
 * Что человек ещё не принял: действующие уведомления для его должности без
 * его отметки, старые первыми.
 */
export const PENDING_SQL = `
  SELECT n."id", n."title", n."body", n."linkUrl", n."createdAt"
  FROM "mandatory_notice" n
  WHERE n."archivedAt" IS NULL
    AND $2::varchar = ANY(n."positions")
    AND NOT EXISTS (
      SELECT 1 FROM "mandatory_notice_ack" ack
      WHERE ack."noticeId" = n."id" AND ack."accountId" = $1
    )
  ORDER BY n."createdAt" ASC, n."id" ASC
`;

/** Должности справочника из списка — чтобы не разослать по опечатке. */
export const KNOWN_POSITIONS_SQL = `
  SELECT "value" FROM "config_option"
  WHERE "category" = 'position' AND "value" = ANY($1::varchar[])
`;
