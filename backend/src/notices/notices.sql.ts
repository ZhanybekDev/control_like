import { ACCOUNT_OF_USER } from '../chat/chat-directory.service';

/** У карточки есть логин на сайте — без него уведомление не увидеть. */
export const HAS_LOGIN = `EXISTS (SELECT 1 FROM "user" u WHERE ${ACCOUNT_OF_USER})`;

/**
 * Получатели уведомления: действующие карточки с логином — с одной из его
 * должностей или выбранные поимённо — и все, кто уже принял (даже если с тех
 * пор сменил должность или уволен — отметка была, отчёт её не теряет). У
 * Zoom-встречи так же остаются все, кто уже зарегистрирован в Zoom.
 */
const RECIPIENTS = `
  recipients AS (
    SELECT a."id" AS "accountId", a."fullName", a."position", a."pssiName",
      a."phone", ack."ackedAt", ack."answer", z."clickedAt",
      (
        SELECT max(c."createdAt") FROM "mandatory_notice_roster_changes" c
        WHERE c."noticeId" = n."id" AND c."accountId" = a."id"
      ) AS "rosterChangesAt",
      CASE WHEN n."kind" = 'zoom' THEN COALESCE(z."attended", false) END
        AS "attended"
    FROM "account" a
    LEFT JOIN "mandatory_notice_ack" ack
      ON ack."accountId" = a."id" AND ack."noticeId" = n."id"
    LEFT JOIN "mandatory_notice_zoom_registrant" z
      ON z."accountId" = a."id" AND z."noticeId" = n."id"
    WHERE (
        a."isActive" AND ${HAS_LOGIN}
        AND (a."position" = ANY(n."positions") OR a."id" = ANY(n."accountIds"))
      )
       OR ack."id" IS NOT NULL
       OR z."id" IS NOT NULL
  )
`;

/** Все уведомления с числом получателей и принявших — список для админа. */
export const NOTICES_SQL = `
  SELECT n."id", n."title", n."body", n."linkUrl", n."positions",
    n."accountIds", n."createdAt", n."archivedAt", u."username" AS "createdBy",
    n."kind", n."startsAt", n."endsAt", n."zoomReportAt", n."zoomReportError",
    n."titleKy", n."bodyKy", n."pssiRoster",
    stats."total", stats."acked", stats."clicked", stats."mismatched"
  FROM "mandatory_notice" n
  LEFT JOIN "user" u ON u."id" = n."createdById"
  CROSS JOIN LATERAL (
    WITH ${RECIPIENTS}
    SELECT count(*)::int AS "total",
      count(*) FILTER (
        WHERE "ackedAt" IS NOT NULL OR "attended" IS TRUE
      )::int AS "acked",
      count(*) FILTER (WHERE "clickedAt" IS NOT NULL)::int AS "clicked",
      count(*) FILTER (WHERE "answer" = 'mismatch')::int AS "mismatched"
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
  ORDER BY (r."ackedAt" IS NULL AND r."attended" IS NOT TRUE) DESC,
    r."fullName" ASC NULLS LAST, r."accountId"
`;

/** Карточка, за которой стоит логин сессии. */
export const ACCOUNT_OF_SESSION_SQL = `
  SELECT a."id", a."position", a."pssiName" FROM "account" a
  JOIN "user" u ON ${ACCOUNT_OF_USER}
  WHERE u."id" = $1 AND a."isActive"
  LIMIT 1
`;

/** За сколько до начала Zoom-встречи появляется окно. */
export const ZOOM_WINDOW_BEFORE = `interval '30 minutes'`;

/**
 * Что человеку показать: действующие уведомления для его должности или для
 * него поимённо, старые первыми. Обычное — пока не нажал «Сделал»;
 * Zoom-встреча — с 30 минут до начала и до конца, пока не перешёл по ссылке.
 */
export const PENDING_SQL = `
  SELECT n."id", n."title", n."body", n."linkUrl", n."createdAt", n."kind",
    n."startsAt", n."endsAt", n."titleKy", n."bodyKy", n."pssiRoster"
  FROM "mandatory_notice" n
  WHERE n."archivedAt" IS NULL
    AND ($2::varchar = ANY(n."positions") OR $1::int = ANY(n."accountIds"))
    AND (
      (n."kind" = 'regular' AND NOT EXISTS (
        SELECT 1 FROM "mandatory_notice_ack" ack
        WHERE ack."noticeId" = n."id" AND ack."accountId" = $1
      ))
      OR (n."kind" = 'zoom'
        AND now() >= n."startsAt" - ${ZOOM_WINDOW_BEFORE}
        AND now() < n."endsAt"
        AND NOT EXISTS (
          SELECT 1 FROM "mandatory_notice_zoom_registrant" z
          WHERE z."noticeId" = n."id" AND z."accountId" = $1
            AND z."clickedAt" IS NOT NULL
        ))
    )
  ORDER BY n."createdAt" ASC, n."id" ASC
`;

/**
 * Zoom-встречи, отчёт по которым пора забрать: закончились больше 10 минут
 * назад (Zoom готовит отчёт не сразу). Первые 3 часа после конца — каждые
 * полчаса заново: ранний отчёт бывает неполным. Потом — только если отчёта
 * так и нет, но не дольше недели.
 */
export const ZOOM_REPORTS_DUE_SQL = `
  SELECT n."id" FROM "mandatory_notice" n
  WHERE n."kind" = 'zoom'
    AND n."endsAt" < $1::timestamptz - interval '10 minutes'
    AND (
      (n."zoomReportAt" IS NULL AND n."endsAt" > $1::timestamptz - interval '7 days')
      OR (n."endsAt" > $1::timestamptz - interval '3 hours'
        AND n."zoomReportAt" < $1::timestamptz - interval '25 minutes')
    )
  ORDER BY n."endsAt" ASC, n."id" ASC
`;

/**
 * Отметить, кто был: `registrantId` среди участников отчёта Zoom. Только
 * добавляет: повторный или неполный отчёт отметку не снимает.
 */
export const MARK_ATTENDED_SQL = `
  UPDATE "mandatory_notice_zoom_registrant"
  SET "attended" = "attended" OR ("registrantId" = ANY($2::varchar[]))
  WHERE "noticeId" = $1
`;

/** Где сотрудник числится и куда прикомандирован — для имени в Zoom. */
const SUBDIVISION_FIELDS = `
  a."id", a."pssiName", a."secondedTo", a."secondedFrom", a."secondedUntil"
`;

/** Кого регистрировать в Zoom при создании: получатели прямо сейчас. */
export const ZOOM_TARGETS_SQL = `
  SELECT ${SUBDIVISION_FIELDS}
  FROM "account" a
  WHERE a."isActive" AND ${HAS_LOGIN}
    AND (a."position" = ANY($1::varchar[]) OR a."id" = ANY($2::int[]))
  ORDER BY a."id"
`;

export const ACCOUNT_SUBDIVISION_SQL = `
  SELECT ${SUBDIVISION_FIELDS} FROM "account" a WHERE a."id" = $1
`;

/**
 * Zoom-встреча, в которую человеку можно войти: адресована ему (должность,
 * поимённо или уже зарегистрирован), не снята и ещё не закончилась.
 */
export const ZOOM_JOINABLE_SQL = `
  SELECT n."id", n."zoomMeetingId" FROM "mandatory_notice" n
  WHERE n."id" = $1 AND n."kind" = 'zoom' AND n."archivedAt" IS NULL
    AND now() < n."endsAt"
    AND (
      $3::varchar = ANY(n."positions") OR $2::int = ANY(n."accountIds")
      OR EXISTS (
        SELECT 1 FROM "mandatory_notice_zoom_registrant" z
        WHERE z."noticeId" = n."id" AND z."accountId" = $2
      )
    )
`;

/** Кого можно выбрать поимённо: действующие карточки с логином. */
export const CANDIDATES_SQL = `
  SELECT a."id" AS "accountId", a."fullName", a."position", a."pssiName"
  FROM "account" a
  WHERE a."isActive" AND ${HAS_LOGIN}
  ORDER BY a."fullName" ASC NULLS LAST, a."id"
`;

/** Из выбранных поимённо — те, кому уведомление действительно дойдёт. */
export const KNOWN_CANDIDATES_SQL = `
  SELECT a."id" FROM "account" a
  WHERE a."id" = ANY($1::int[]) AND a."isActive" AND ${HAS_LOGIN}
`;

/** Должности справочника из списка — чтобы не разослать по опечатке. */
export const KNOWN_POSITIONS_SQL = `
  SELECT "value" FROM "config_option"
  WHERE "category" = 'position' AND "value" = ANY($1::varchar[])
`;

/** Откомандирование действует на дату `$2`. */
const SECONDED_NOW = `
  a."secondedTo" IS NOT NULL AND a."secondedFrom" IS NOT NULL
  AND $2 >= a."secondedFrom"
  AND (a."secondedUntil" IS NULL OR $2 <= a."secondedUntil")
`;

/**
 * Состав ПССИ `$1` для сверки на дату `$2`: действующие карточки, числящиеся
 * в нём (с логином и без: сверяется штат, а не пользователи сайта), и
 * прикомандированные к нему из других ПССИ. У командированных — направление
 * (`out` — от нас, `in` — к нам), второй ПССИ и сроки; они первыми: их состав
 * меняется чаще всего.
 */
export const PSSI_ROSTER_SQL = `
  SELECT r.* FROM (
    SELECT a."id" AS "accountId", a."fullName", a."position", a."phone",
      CASE
        WHEN a."pssiName" = $1 AND a."secondedTo" <> $1 AND ${SECONDED_NOW} THEN 'out'
        WHEN a."pssiName" <> $1 AND ${SECONDED_NOW} THEN 'in'
      END AS "secondment",
      CASE WHEN a."pssiName" = $1 THEN a."secondedTo" ELSE a."pssiName" END
        AS "secondmentPssi",
      a."secondedFrom", a."secondedUntil"
    FROM "account" a
    WHERE a."isActive"
      AND (a."pssiName" = $1 OR (a."secondedTo" = $1 AND ${SECONDED_NOW}))
  ) r
  ORDER BY (r."secondment" IS NULL), r."fullName" ASC NULLS LAST, r."accountId"
`;

/** Последние правки получателя к сверке — их отдают админу. */
export const LATEST_ROSTER_CHANGES_SQL = `
  SELECT c."objectKey", c."createdAt", a."fullName", a."pssiName"
  FROM "mandatory_notice_roster_changes" c
  JOIN "account" a ON a."id" = c."accountId"
  WHERE c."noticeId" = $1 AND c."accountId" = $2
  ORDER BY c."createdAt" DESC, c."id" DESC
  LIMIT 1
`;

export const INSERT_ROSTER_CHANGES_SQL = `
  INSERT INTO "mandatory_notice_roster_changes" ("noticeId", "accountId", "objectKey")
  VALUES ($1, $2, $3)
`;
