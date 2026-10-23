/** Один и тот же состав командировок для карточек и итогов дерева. */
export function secondmentCtes(first: number, last: number): string {
  return `unit_entries AS (
    SELECT p."id", p."pssiName"
    FROM "org_position" p
    LEFT JOIN "org_position" parent ON parent."id" = p."parentId"
    WHERE parent."id" IS NULL OR parent."pssiName" <> p."pssiName"
  ), seconded AS (
    SELECT a.* FROM "account" a
    WHERE NULLIF(btrim(a."secondedTo"), '') IS NOT NULL
      AND a."secondedTo" <> a."pssiName"
      AND a."secondedFrom" IS NOT NULL
      AND $${first}::text <= $${last}::text
      AND a."secondedFrom" <= $${last}::text
      AND (a."secondedUntil" IS NULL OR
        (a."secondedUntil" >= $${first}::text AND a."secondedUntil" >= a."secondedFrom"))
  )`;
}

// $1/$2: даты, $3: роль видна, $4/$5: границы месяца, $6: метрики видны, $7: статус.
export const ORG_SECONDMENTS_SQL = `
  WITH ${secondmentCtes(1, 2)}
  SELECT a."positionId" AS "sourcePositionId", p."title" AS "positionTitle",
    a."pssiName" AS "homePssiName", a."secondedTo",
    (SELECT CASE WHEN count(*) = 1 THEN min(e."id") END
     FROM unit_entries e WHERE e."pssiName" = a."secondedTo") AS "targetPositionId",
    json_build_object(
      'id', a."id", 'fullName', a."fullName",
      'username', CASE WHEN a."showsInstagram" THEN a."username" ELSE NULL END,
      'pssiName', a."secondedTo", 'isActive', a."isActive",
      'hasAvatar', (a."avatarMime" IS NOT NULL), 'updatedAt', a."updatedAt",
      'roleName', CASE WHEN $3 THEN r."name" ELSE NULL END
    ) AS "holder",
    CASE WHEN $6 THEN json_build_object('done', tasks."done", 'total', tasks."total")
      ELSE NULL END AS "metrics"
  FROM seconded a
  LEFT JOIN "org_position" p ON p."id" = a."positionId"
  LEFT JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
  LEFT JOIN "role" r ON r."code" = u."role"
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS "total", count(*) FILTER (WHERE t."status" = $7)::int AS "done"
    FROM "task" t WHERE $6 AND t."assigneeId" = u."id"
      AND t."createdAt" >= $4::timestamp AND t."createdAt" < $5::timestamp
  ) tasks ON TRUE
  ORDER BY a."secondedTo", a."id"
`;
