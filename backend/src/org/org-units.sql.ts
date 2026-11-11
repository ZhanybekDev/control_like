/**
 * Запросы оргструктуры из блоков. В структуре считаются только действующие
 * карточки (`isActive`): уволенный в блоке не числится.
 */

/** Подразделение, чьих людей раскладывают по блокам по должности. */
export const CENTRAL_OFFICE = 'Центральный аппарат';

/**
 * Где стоит каждый действующий сотрудник ЦА.
 *
 * 1. Закреплён вручную (`orgUnitId`) — там.
 * 2. Иначе — в блоке, у которого есть его должность, если такой блок один.
 * 3. Должность у нескольких блоков или ни у одного — без блока
 *    (`titleUnits` говорит, почему: 0 — ничьей нет, 2+ — спорная).
 */
const MEMBERS = `
  title_units AS (
    SELECT t."title", min(u."id") AS "unitId", count(*)::int AS "units"
    FROM "org_unit" u
    CROSS JOIN LATERAL unnest(u."positions") AS t("title")
    GROUP BY t."title"
  ),
  members AS (
    SELECT a."id" AS "accountId", a."fullName", a."position", a."pssiName",
      (a."avatarMime" IS NOT NULL) AS "hasAvatar", a."updatedAt",
      COALESCE(a."orgUnitId",
        CASE WHEN tu."units" = 1 THEN tu."unitId" END) AS "unitId",
      (a."orgUnitId" IS NOT NULL) AS "pinned",
      COALESCE(tu."units", 0) AS "titleUnits"
    FROM "account" a
    LEFT JOIN title_units tu ON tu."title" = a."position"
    WHERE a."isActive" AND a."pssiName" = '${CENTRAL_OFFICE}'
  )
`;

/**
 * Все блоки с числом своих людей. У блока руководства с одним человеком —
 * его имя: оно пишется прямо в блоке.
 */
export const UNITS_SQL = `
  WITH ${MEMBERS}
  SELECT u."id", u."name", u."kind", u."positions", u."parentId",
    u."sortOrder", u."staffQuota",
    own."count" AS "ownCount",
    CASE WHEN u."kind" = 'leadership' AND own."count" = 1 THEN (
      SELECT m."fullName" FROM members m WHERE m."unitId" = u."id"
    ) END AS "holderName"
  FROM "org_unit" u
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS "count" FROM members m WHERE m."unitId" = u."id"
  ) own
  ORDER BY u."sortOrder", u."id"
`;

/**
 * ПССИ из «Конфигурации» с областью и числом людей — содержимое блока
 * «Территориальные подразделения». Центральный аппарат сюда не входит: его
 * люди стоят в блоках.
 */
export const TERRITORIAL_SQL = `
  SELECT o."id", o."value" AS "name", o."regionId", r."name" AS "regionName",
    count(a."id")::int AS "count"
  FROM "config_option" o
  LEFT JOIN "subdivision_region" r ON r."id" = o."regionId"
  LEFT JOIN "account" a ON a."pssiName" = o."value" AND a."isActive"
  WHERE o."category" = 'subdivision' AND o."value" <> '${CENTRAL_OFFICE}'
  GROUP BY o."id", o."value", o."regionId", r."name"
  ORDER BY r."name" NULLS LAST, o."value"
`;

export const UNIT_PEOPLE_SQL = `
  WITH ${MEMBERS}
  SELECT m."accountId", m."fullName", m."position", m."pssiName",
    m."hasAvatar", m."updatedAt", m."pinned"
  FROM members m
  WHERE m."unitId" = $1
  ORDER BY m."fullName" ASC NULLS LAST, m."accountId"
`;

export const SUBDIVISION_PEOPLE_SQL = `
  SELECT a."id" AS "accountId", a."fullName", a."position", a."pssiName",
    (a."avatarMime" IS NOT NULL) AS "hasAvatar", a."updatedAt", false AS "pinned"
  FROM "account" a
  JOIN "config_option" o
    ON o."value" = a."pssiName" AND o."category" = 'subdivision'
  WHERE o."id" = $1 AND a."isActive"
  ORDER BY a."fullName" ASC NULLS LAST, a."id"
`;

/**
 * Сотрудники ЦА и где каждый стоит: для закрепления и для списка «без
 * блока». Без блока — первыми.
 */
export const CANDIDATES_SQL = `
  WITH ${MEMBERS}
  SELECT m."accountId", m."fullName", m."position", m."pssiName",
    m."hasAvatar", m."updatedAt", m."pinned", m."titleUnits",
    m."unitId" AS "orgUnitId", u."name" AS "orgUnitName"
  FROM members m
  LEFT JOIN "org_unit" u ON u."id" = m."unitId"
  ORDER BY (m."unitId" IS NULL) DESC, m."fullName" ASC NULLS LAST, m."accountId"
`;

/** Должности справочника из списка — чтобы не завести блоку несуществующую. */
export const KNOWN_POSITIONS_SQL = `
  SELECT "value" FROM "config_option"
  WHERE "category" = 'position' AND "value" = ANY($1::varchar[])
`;

/** Цепочка вверх от блока, включая его самого. `CYCLE` — от петли в данных. */
export const UNIT_ANCESTORS_SQL = `
  WITH RECURSIVE chain AS (
    SELECT u."id", u."parentId" FROM "org_unit" u WHERE u."id" = $1
    UNION ALL
    SELECT u."id", u."parentId" FROM "org_unit" u
    JOIN chain ON u."id" = chain."parentId"
  ) CYCLE "id" SET looped USING trail
  SELECT "id" FROM chain WHERE NOT looped
`;

/** Правки структуры — по одной: две разом могли бы замкнуть петлю. */
export const LOCK_ORG_UNITS_SQL = `SELECT pg_advisory_xact_lock(1794100)`;
