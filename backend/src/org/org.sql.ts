import { effectiveSubdivisionSqlPositional } from '../accounts/lib/secondment.sql';

/**
 * Запросы оргструктуры одним местом.
 *
 * Вынесены из сервисов по той же причине, что `secondment.sql.ts`: рекурсия по
 * `managerId` встречается четырежды — поддерево, путь вверх для проверки цикла,
 * путь вверх для проверки «предок», хлебные крошки, — и четыре копии разъехались
 * бы на первой правке. Разъехавшись, они дали бы худшее из возможного: проверка
 * цикла, считающая иерархию не так, как её считает дерево.
 *
 * КАЖДЫЙ рекурсивный запрос здесь несёт `CYCLE` (PostgreSQL 14+, у нас 17).
 * Ациклчность не выражается ограничением базы, её держит приложение — а прямой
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
 * Колонки узла дерева.
 *
 * `$1` — сегодняшняя дата (командировка), `$2` — показывать ли роль логина.
 * Роль решается здесь, а не в разметке: право `accounts.view` есть не у всех,
 * а спрятанное на клиенте всё равно доехало бы в браузер — так уже было
 * с ПИНами (см. MEMORY.md).
 */
export function orgNodeColumns(): string {
  return `
    a."id",
    a."managerId",
    a."fullName",
    CASE WHEN a."showsInstagram" THEN a."username" ELSE NULL END AS "username",
    a."position",
    ${effectiveSubdivisionSqlPositional('a', 1)} AS "pssiName",
    a."isActive",
    (a."avatarMime" IS NOT NULL) AS "hasAvatar",
    a."updatedAt",
    CASE WHEN $2 THEN r."name" ELSE NULL END AS "roleName",
    COALESCE(kids."childCount", 0)::int AS "childCount"
  `;
}

/**
 * Откуда берутся колонки узла: роль логина и число подчинённых.
 *
 * `$3` — включать ли выключенных сотрудников. Он же в подсчёте детей: иначе
 * кнопка раскрытия обещала бы троих, а разворачивала одного, и это читалось бы
 * как поломка, а не как фильтр.
 */
function orgNodeFrom(): string {
  return `
    FROM "account" a
    LEFT JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
    LEFT JOIN "role" r ON r."code" = u."role"
    LEFT JOIN (
      SELECT c."managerId", count(*)::int AS "childCount"
      FROM "account" c
      WHERE c."managerId" IS NOT NULL AND ($3 OR c."isActive")
      GROUP BY c."managerId"
    ) kids ON kids."managerId" = a."id"
  `;
}

/** Всё дерево разом. Для онбординга: людей десятки, и ленивая подгрузка здесь
 *  добавила бы запросов, а не сняла их. */
export const ALL_NODES_SQL = `
  SELECT ${orgNodeColumns()}
  ${orgNodeFrom()}
  WHERE ($3 OR a."isActive")
  ORDER BY a."fullName" ASC NULLS LAST, a."id" ASC
`;

/** Прямые подчинённые узла; `$4 IS NULL` — корни дерева. */
export const CHILDREN_SQL = `
  SELECT ${orgNodeColumns()}
  ${orgNodeFrom()}
  WHERE ($3 OR a."isActive")
    AND ($4::int IS NULL AND a."managerId" IS NULL OR a."managerId" = $4::int)
  ORDER BY a."fullName" ASC NULLS LAST, a."id" ASC
`;

/** Один узел по идентификатору — ответ на смену руководителя. */
export const NODE_BY_ID_SQL = `
  SELECT ${orgNodeColumns()}
  ${orgNodeFrom()}
  WHERE a."id" = $4::int
`;

/**
 * Цепочка руководителей вверх от `$1`, включая сам узел.
 *
 * Одна формула на два вопроса: «не замкнётся ли круг, если назначить X
 * руководителем Y» (идём вверх от X и ищем Y) и «вправе ли отправитель дёргать
 * получателя» (идём вверх от получателя и ищем отправителя).
 */
export const ANCESTORS_SQL = `
  WITH RECURSIVE up AS (
    SELECT a."id", a."managerId"
    FROM "account" a
    WHERE a."id" = $1::int
    UNION ALL
    SELECT a."id", a."managerId"
    FROM "account" a
    JOIN up ON a."id" = up."managerId"
  ) CYCLE "id" SET "isCycle" USING "cyclePath"
  SELECT up."id"
  FROM up
  WHERE NOT up."isCycle"
`;

/**
 * Метрики задач по поддеревьям — один запрос на весь экран.
 *
 * `$1` — массив узлов, `$2`/`$3` — границы месяца, `$4` — статус закрытой задачи.
 *
 * Считается за один проход: `sub` разворачивает поддерево каждого запрошенного
 * узла, `stats` считает задачи только тех, кто в эти поддеревья попал, а внешний
 * `SELECT` складывает их и отдельно вынимает собственные числа корня через
 * `FILTER`. Запрос на узел означал бы сорок запросов на один экран.
 *
 * Задача принадлежит тому, КОМУ она выдана (`assigneeId`): метрика отвечает на
 * вопрос «сколько работы закрыл отдел», а не «сколько её отдел раздал».
 */
export const SUBTREE_TASK_METRICS_SQL = `
  WITH RECURSIVE sub AS (
    SELECT a."id" AS "rootId", a."id" AS "nodeId"
    FROM "account" a
    WHERE a."id" = ANY($1::int[])
    UNION ALL
    SELECT s."rootId", c."id"
    FROM sub s
    JOIN "account" c ON c."managerId" = s."nodeId"
  ) CYCLE "nodeId" SET "isCycle" USING "cyclePath",
  stats AS (
    SELECT a."id" AS "accountId",
           count(t."id")::int AS "total",
           count(t."id") FILTER (WHERE t."status" = $4)::int AS "done"
    FROM "account" a
    ${LOGIN_JOIN}
    LEFT JOIN "task" t
      ON t."assigneeId" = u."id"
     AND t."createdAt" >= $2
     AND t."createdAt" < $3
    WHERE a."id" IN (SELECT "nodeId" FROM sub WHERE NOT "isCycle")
    GROUP BY a."id"
  )
  SELECT s."rootId" AS "accountId",
         COALESCE(sum(st."total"), 0)::int AS "subtreeTotal",
         COALESCE(sum(st."done"), 0)::int AS "subtreeDone",
         COALESCE(sum(st."total") FILTER (WHERE st."accountId" = s."rootId"), 0)::int AS "ownTotal",
         COALESCE(sum(st."done") FILTER (WHERE st."accountId" = s."rootId"), 0)::int AS "ownDone"
  FROM sub s
  LEFT JOIN stats st ON st."accountId" = s."nodeId"
  WHERE NOT s."isCycle"
  GROUP BY s."rootId"
`;

/** Когда эта пара общалась в последний раз — основание для паузы. */
export const LAST_NUDGE_SQL = `
  SELECT n."sentAt"
  FROM "org_nudge" n
  WHERE n."senderAccountId" = $1 AND n."recipientAccountId" = $2
  ORDER BY n."sentAt" DESC
  LIMIT 1
`;
