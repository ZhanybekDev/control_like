import { effectiveSubdivisionSqlPositional } from '../accounts/lib/secondment.sql';

/**
 * Запросы оргструктуры одним местом.
 *
 * Вынесены из сервисов по той же причине, что `secondment.sql.ts`: рекурсия по
 * `parentId` должностей встречается трижды — поддерево для метрик, цепочка
 * вверх для проверки цикла, она же для проверки «выше по иерархии», — и три
 * копии разъехались бы на первой правке. Разъехавшись, они дали бы худшее из
 * возможного: проверка цикла, считающая иерархию не так, как её считает дерево.
 *
 * Узел дерева — ДОЛЖНОСТЬ, а не человек: подчинение идёт между должностями,
 * люди на них — держатели, их может быть несколько или ни одного.
 *
 * КАЖДЫЙ рекурсивный запрос здесь несёт `CYCLE` (PostgreSQL 14+, у нас 17).
 * Ацикличность не выражается ограничением базы, её держит приложение — а прямой
 * UPDATE мимо приложения способен завести петлю. Без `CYCLE` такая петля не
 * вернула бы ошибку, а подвесила бы соединение навсегда.
 */

/** Статус, которым задача считается закрытой. «Выполнено» ставит себе сам
 *  исполнитель, «Принято» — тот, кто выдавал; закрывает задачу второе.
 *  То же значение, по которому считает КПД (`kpd-activity.service.ts`). */
export const TASK_STATUS_ACCEPTED = 'Принято';

/**
 * Связь карточки сотрудника с его логином.
 *
 * Внешнего ключа между ними нет — связь это совпадение имени логина, и формула
 * повторяет `loginUsernameOf()` из `common/login-username.ts`. Забыть про
 * `COALESCE` значит потерять задачи каждого, у кого проставлен Telegram.
 */
const LOGIN_JOIN = `JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")`;

/**
 * Держатели должности одним JSON-массивом — по строке на должность.
 *
 * `$1` — сегодняшняя дата (командировка), `$2` — показывать ли роль логина,
 * `$3` — включать ли выключенных сотрудников. Роль решается здесь, а не в
 * разметке: право `accounts.view` есть не у всех, а спрятанное на клиенте всё
 * равно доехало бы в браузер — так уже было с ПИНами (см. MEMORY.md).
 *
 * Пустой массив, а не `NULL`, у вакантной должности: клиенту нужен список,
 * а «нет держателей» — это список без элементов, не отсутствие списка.
 */
function holdersOf(): string {
  return `
    LEFT JOIN LATERAL (
      SELECT COALESCE(json_agg(json_build_object(
        'id', a."id",
        'fullName', a."fullName",
        'username', CASE WHEN a."showsInstagram" THEN a."username" ELSE NULL END,
        'pssiName', ${effectiveSubdivisionSqlPositional('a', 1)},
        'isActive', a."isActive",
        'hasAvatar', (a."avatarMime" IS NOT NULL),
        'updatedAt', a."updatedAt",
        'roleName', CASE WHEN $2 THEN r."name" ELSE NULL END
      ) ORDER BY a."fullName" ASC NULLS LAST, a."id" ASC), '[]'::json) AS "holders"
      FROM "account" a
      LEFT JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      LEFT JOIN "role" r ON r."code" = u."role"
      WHERE a."positionId" = p."id" AND ($3 OR a."isActive")
    ) h ON TRUE
  `;
}

/**
 * Колонки узла дерева и откуда они берутся.
 *
 * Число подчинённых считается по должностям, а не по людям: под «Начальником
 * ПССИ» три должности, даже если на одной из них сейчас никого. Это и есть
 * ответ на вопрос «что тут раскроется».
 */
function orgNodeSelect(): string {
  return `
    SELECT
      p."id",
      p."parentId",
      p."title",
      p."pssiName",
      COALESCE(kids."childCount", 0)::int AS "childCount",
      h."holders"
    FROM "org_position" p
    LEFT JOIN (
      SELECT c."parentId", count(*)::int AS "childCount"
      FROM "org_position" c
      WHERE c."parentId" IS NOT NULL
      GROUP BY c."parentId"
    ) kids ON kids."parentId" = p."id"
    ${holdersOf()}
  `;
}

const NODE_ORDER = `ORDER BY p."pssiName" ASC, p."title" ASC, p."id" ASC`;

/** Всё дерево разом. Для онбординга: должностей десятки, и ленивая подгрузка
 *  здесь добавила бы запросов, а не сняла их. */
export const ALL_NODES_SQL = `
  ${orgNodeSelect()}
  ${NODE_ORDER}
`;

/** Подчинённые должности узла; `$4 IS NULL` — корни дерева. */
export const CHILDREN_SQL = `
  ${orgNodeSelect()}
  WHERE ($4::int IS NULL AND p."parentId" IS NULL OR p."parentId" = $4::int)
  ${NODE_ORDER}
`;

/** Одна должность по идентификатору — ответ на смену вышестоящей и на создание. */
export const NODE_BY_ID_SQL = `
  ${orgNodeSelect()}
  WHERE p."id" = $4::int
`;

/**
 * Цепочка вышестоящих должностей вверх от `$1`, включая саму должность.
 *
 * Одна формула на два вопроса: «не замкнётся ли круг, если подвесить X под Y»
 * (идём вверх от Y и ищем X) и «вправе ли отправитель дёргать получателя»
 * (идём вверх от должности получателя и ищем должность отправителя).
 */
export const ANCESTORS_SQL = `
  WITH RECURSIVE up AS (
    SELECT p."id", p."parentId"
    FROM "org_position" p
    WHERE p."id" = $1::int
    UNION ALL
    SELECT p."id", p."parentId"
    FROM "org_position" p
    JOIN up ON p."id" = up."parentId"
  ) CYCLE "id" SET "isCycle" USING "cyclePath"
  SELECT up."id"
  FROM up
  WHERE NOT up."isCycle"
`;

/**
 * Метрики задач по поддеревьям должностей — один запрос на весь экран.
 *
 * `$1` — массив должностей, `$2`/`$3` — границы месяца, `$4` — статус закрытой
 * задачи.
 *
 * Считается за один проход: `sub` разворачивает поддерево каждой запрошенной
 * должности, `stats` считает задачи КАЖДОГО держателя тех должностей, что в
 * эти поддеревья попали, `totals` складывает их по корню, а `holders` собирает
 * числа людей на самой запрошенной должности в JSON. Запрос на узел означал
 * бы сорок запросов на один экран.
 *
 * Держатели — отдельно от суммы, потому что карточка в дереве — человек, а не
 * должность: на «Специалисте» стоят трое, и у каждого свои цифры. Складывать
 * их обратно — дело клиента. Логин здесь через LEFT JOIN: у кого логина нет,
 * тот задач иметь не может, но строку с нулями получить обязан — иначе на
 * карточке он выглядел бы как тот, чьи цифры не приехали.
 *
 * Задача принадлежит тому, КОМУ она выдана (`assigneeId`): метрика отвечает на
 * вопрос «сколько работы закрыл отдел», а не «сколько её отдел раздал».
 * Считаются все держатели, и выключенные тоже: задача, выданная человеку в
 * этом месяце, не перестаёт быть работой отдела оттого, что он уволился.
 */
export const SUBTREE_TASK_METRICS_SQL = `
  WITH RECURSIVE sub AS (
    SELECT p."id" AS "rootId", p."id" AS "nodeId"
    FROM "org_position" p
    WHERE p."id" = ANY($1::int[])
    UNION ALL
    SELECT s."rootId", c."id"
    FROM sub s
    JOIN "org_position" c ON c."parentId" = s."nodeId"
  ) CYCLE "nodeId" SET "isCycle" USING "cyclePath",
  stats AS (
    SELECT a."positionId",
           a."id" AS "accountId",
           count(t."id")::int AS "total",
           count(t."id") FILTER (WHERE t."status" = $4)::int AS "done"
    FROM "account" a
    LEFT ${LOGIN_JOIN}
    LEFT JOIN "task" t
      ON t."assigneeId" = u."id"
     AND t."createdAt" >= $2
     AND t."createdAt" < $3
    WHERE a."positionId" IN (SELECT "nodeId" FROM sub WHERE NOT "isCycle")
    GROUP BY a."positionId", a."id"
  ),
  totals AS (
    SELECT s."rootId" AS "positionId",
           COALESCE(sum(st."total"), 0)::int AS "subtreeTotal",
           COALESCE(sum(st."done"), 0)::int AS "subtreeDone"
    FROM sub s
    LEFT JOIN stats st ON st."positionId" = s."nodeId"
    WHERE NOT s."isCycle"
    GROUP BY s."rootId"
  ),
  holders AS (
    SELECT st."positionId",
           json_agg(
             json_build_object(
               'accountId', st."accountId",
               'done', st."done",
               'total', st."total"
             )
             ORDER BY st."accountId"
           ) AS "holders"
    FROM stats st
    WHERE st."positionId" = ANY($1::int[])
    GROUP BY st."positionId"
  )
  SELECT tt."positionId",
         tt."subtreeTotal",
         tt."subtreeDone",
         COALESCE(h."holders", '[]'::json) AS "holders"
  FROM totals tt
  LEFT JOIN holders h ON h."positionId" = tt."positionId"
`;

/** Сотрудники, которых в дереве нет: должность в карточке не проставлена. */
export const UNPLACED_SQL = `
  SELECT a."id", a."fullName", a."pssiName"
  FROM "account" a
  WHERE a."positionId" IS NULL AND a."isActive"
  ORDER BY a."fullName" ASC NULLS LAST, a."id" ASC
`;

/** Когда эта пара общалась в последний раз — основание для паузы. */
export const LAST_NUDGE_SQL = `
  SELECT n."sentAt"
  FROM "org_nudge" n
  WHERE n."senderAccountId" = $1 AND n."recipientAccountId" = $2
  ORDER BY n."sentAt" DESC
  LIMIT 1
`;
