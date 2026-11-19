/**
 * Запросы оргструктуры из блоков. В структуре считаются только действующие
 * карточки (`isActive`): уволенный в блоке не числится.
 */

/** Центральный аппарат: его людей, не попавших ни в один блок, показывает «Без блока». */
export const CENTRAL_OFFICE = 'Центральный аппарат';

/**
 * Кто в каком блоке. Человек в блоке, если у блока его должность («все с
 * этой должностью»), его подразделение («всё подразделение») или он добавлен
 * поимённо. Одна строка на пару «блок — человек»; человек может стоять в
 * нескольких блоках. Только действующие карточки.
 */
const UNIT_MEMBERS = `
  unit_members AS (
    SELECT u."id" AS "unitId", a."id" AS "accountId",
      (a."position" = ANY(u."positions")) AS "byPosition",
      (a."pssiName" = ANY(u."subdivisions")) AS "bySubdivision",
      (m."accountId" IS NOT NULL) AS "pinned"
    FROM "org_unit" u
    JOIN "account" a ON a."isActive"
    LEFT JOIN "org_unit_member" m
      ON m."unitId" = u."id" AND m."accountId" = a."id"
    WHERE a."position" = ANY(u."positions")
       OR a."pssiName" = ANY(u."subdivisions")
       OR m."accountId" IS NOT NULL
  )
`;

const PERSON_FIELDS = `
  a."id" AS "accountId", a."fullName", a."position", a."pssiName",
  (a."avatarMime" IS NOT NULL) AS "hasAvatar", a."updatedAt"
`;

/**
 * Все блоки с числом своих людей. У блока руководства с одним человеком —
 * его имя: оно пишется прямо в блоке.
 */
export const UNITS_SQL = `
  WITH ${UNIT_MEMBERS}
  SELECT u."id", u."name", u."labelRu", u."labelKy", u."kind", u."positions", u."subdivisions",
    u."parentId", u."sortOrder", u."staffQuota", u."duties",
    own."count" AS "ownCount",
    CASE WHEN u."kind" = 'leadership' AND own."count" = 1 THEN (
      SELECT a."fullName" FROM unit_members um
      JOIN "account" a ON a."id" = um."accountId"
      WHERE um."unitId" = u."id"
    ) END AS "holderName"
  FROM "org_unit" u
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS "count" FROM unit_members um
    WHERE um."unitId" = u."id"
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

/** Люди блока и почему каждый в нём: по должности, подразделению, поимённо. */
export const UNIT_PEOPLE_SQL = `
  WITH ${UNIT_MEMBERS}
  SELECT ${PERSON_FIELDS}, um."byPosition", um."bySubdivision", um."pinned"
  FROM unit_members um
  JOIN "account" a ON a."id" = um."accountId"
  WHERE um."unitId" = $1
  ORDER BY a."fullName" ASC NULLS LAST, a."id"
`;

export const SUBDIVISION_PEOPLE_SQL = `
  SELECT ${PERSON_FIELDS}, false AS "byPosition", true AS "bySubdivision",
    false AS "pinned"
  FROM "account" a
  JOIN "config_option" o
    ON o."value" = a."pssiName" AND o."category" = 'subdivision'
  WHERE o."id" = $1 AND a."isActive"
  ORDER BY a."fullName" ASC NULLS LAST, a."id"
`;

/**
 * Все действующие сотрудники и в каких блоках они стоят — для выбора
 * «кого-то конкретного» и для списка «без блока» (его фильтрует страница:
 * Центральный аппарат, ни одного блока).
 */
export const CANDIDATES_SQL = `
  WITH ${UNIT_MEMBERS}
  SELECT ${PERSON_FIELDS},
    COALESCE(array_agg(u."id" ORDER BY u."id") FILTER (WHERE u."id" IS NOT NULL), '{}') AS "unitIds",
    COALESCE(array_agg(u."name" ORDER BY u."id") FILTER (WHERE u."id" IS NOT NULL), '{}') AS "unitNames"
  FROM "account" a
  LEFT JOIN unit_members um ON um."accountId" = a."id"
  LEFT JOIN "org_unit" u ON u."id" = um."unitId"
  WHERE a."isActive"
  GROUP BY a."id"
  ORDER BY a."fullName" ASC NULLS LAST, a."id"
`;

/**
 * Карточка человека для коллег. Колонки перечислены явно, чтобы новая колонка
 * `account` сюда сама не попала. `showsInstagram` и сроки командировки
 * выбираются не для показа: по ним сервис решает, отдать ли логин и место
 * командировки на сегодня. Блоки — из того же `unit_members`, что счётчики и
 * кандидаты: одна строка на пару «блок — человек», дублей нет.
 */
export const PERSON_CARD_SQL = `
  WITH ${UNIT_MEMBERS}
  SELECT a."id", a."fullName", a."position", a."pssiName", a."username",
    a."showsInstagram", a."birthDate", a."secondedTo", a."secondedFrom",
    a."secondedUntil", (a."avatarMime" IS NOT NULL) AS "hasAvatar", a."updatedAt",
    COALESCE(
      json_agg(
        json_build_object(
          'id', u."id", 'name', u."name",
          'labelRu', u."labelRu", 'labelKy', u."labelKy"
        ) ORDER BY u."sortOrder", u."id"
      ) FILTER (WHERE u."id" IS NOT NULL),
      '[]'::json
    ) AS "units"
  FROM "account" a
  LEFT JOIN unit_members um ON um."accountId" = a."id"
  LEFT JOIN "org_unit" u ON u."id" = um."unitId"
  WHERE a."id" = $1 AND a."isActive"
  GROUP BY a."id"
`;

/** Подразделения справочника из списка — чтобы не завести блоку несуществующее. */
export const KNOWN_SUBDIVISIONS_SQL = `
  SELECT "value" FROM "config_option"
  WHERE "category" = 'subdivision' AND "value" = ANY($1::varchar[])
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
