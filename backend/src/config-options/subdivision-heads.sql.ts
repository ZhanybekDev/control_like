/**
 * «Текущий старший» подразделения — для карточки ПССИ в конфигурации.
 *
 * Старший определяется по должности сотрудника, самая высокая первой:
 * директор, его заместитель, начальник отдела (областные отделы контроля),
 * старший судебный исполнитель (районные САКБ), его и. о. Остальные
 * должности старшими не считаются — лучше «нет старшего», чем случайный
 * исполнитель. При равных должностях — тот, кто заведён раньше.
 */
export const SUBDIVISION_HEADS_SQL = `
  SELECT DISTINCT ON (a."pssiName")
    a."id", a."fullName", a."position", a."pssiName"
  FROM "account" a
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN a."position" = 'Директор' THEN 1
      WHEN a."position" LIKE 'Директордун орун басары%' THEN 2
      WHEN a."position" = 'Бөлүм башчысы'
        OR a."position" LIKE '%бөлүмүнүн башчысы' THEN 3
      WHEN a."position" = 'Улук сот аткаруучу' THEN 4
      WHEN a."position" LIKE 'Улук сот аткаруучу%' THEN 5
    END AS "rank"
  ) r
  WHERE a."isActive" AND a."pssiName" IS NOT NULL AND r."rank" IS NOT NULL
  ORDER BY a."pssiName", r."rank", a."id"
`;
