import { secondmentCtes } from './org-secondments.sql';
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
 * человек на ней — держатель, один или ни одного (`UQ_account_position_holder`).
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
 * Держатель должности одним JSON-объектом — по строке на должность.
 *
 * `$1` — сегодняшняя дата (командировка), `$2` — показывать ли роль логина.
 * Роль решается здесь, а не в разметке: право `accounts.view` есть не у всех,
 * а спрятанное на клиенте всё равно доехало бы в браузер.
 *
 * Держатель показывается и выключенным: место персональное, и пока карточка на
 * него ссылается, оно занято — новый сотрудник с той же должностью его не
 * получит. Спрятать выключенного значило бы показать место вакантным, каким
 * оно не является; что человек выключен, видно по признаку `isActive`.
 *
 * `NULL` у вакантной должности: держателя нет — и это отсутствие объекта, а не
 * объект с пустыми полями. Больше одной строки быть не может — держит индекс.
 */
function holderOf(): string {
  return `
    LEFT JOIN LATERAL (
      SELECT json_build_object(
        'id', a."id",
        'fullName', a."fullName",
        'username', CASE WHEN a."showsInstagram" THEN a."username" ELSE NULL END,
        'pssiName', ${effectiveSubdivisionSqlPositional('a', 1)},
        'homePssiName', a."pssiName",
        'isActive', a."isActive",
        'hasAvatar', (a."avatarMime" IS NOT NULL),
        'updatedAt', a."updatedAt",
        'roleName', CASE WHEN $2 THEN r."name" ELSE NULL END
      ) AS "holder"
      FROM "account" a
      LEFT JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      LEFT JOIN "role" r ON r."code" = u."role"
      WHERE a."positionId" = p."id"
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
      h."holder"
    FROM "org_position" p
    LEFT JOIN (
      SELECT c."parentId", count(*)::int AS "childCount"
      FROM "org_position" c
      WHERE c."parentId" IS NOT NULL
      GROUP BY c."parentId"
    ) kids ON kids."parentId" = p."id"
    ${holderOf()}
  `;
}

const NODE_ORDER = `ORDER BY p."pssiName" ASC, p."title" ASC, p."id" ASC`;

/** Всё дерево разом. Для онбординга: должностей десятки, и ленивая подгрузка
 *  здесь добавила бы запросов, а не сняла их. */
export const ALL_NODES_SQL = `
  ${orgNodeSelect()}
  ${NODE_ORDER}
`;

/** Подчинённые должности узла; `$3 IS NULL` — корни дерева. */
export const CHILDREN_SQL = `
  ${orgNodeSelect()}
  WHERE ($3::int IS NULL AND p."parentId" IS NULL OR p."parentId" = $3::int)
  ${NODE_ORDER}
`;

/** Одна должность по идентификатору — ответ на смену вышестоящей и на создание. */
export const NODE_BY_ID_SQL = `
  ${orgNodeSelect()}
  WHERE p."id" = $3::int
`;

/**
 * Место директора и кто на нём, в одной строке. Подразделение не участвует:
 * директор один на всю организацию (`UQ_org_position_director`).
 */
export const DIRECTOR_SEAT_SQL = `
  SELECT p."id", a."fullName" AS "holder"
  FROM "org_position" p
  LEFT JOIN "account" a ON a."positionId" = p."id"
  WHERE p."title" = $1
  LIMIT 1
`;

/**
 * Свободное место с таким названием в таком подразделении — самое давнее.
 *
 * Занято место, пока на него ссылается хоть одна карточка, выключенная тоже:
 * выключенный сотрудник с места не снят, и отдать его место другому значило
 * бы посадить двоих на одно — индекс этого и не позволит. Самое давнее — чтобы
 * два одинаковых свободных места занимались в предсказуемом порядке, а не в
 * порядке чтения с диска.
 */
export const VACANT_POSITION_SQL = `
  SELECT p."id"
  FROM "org_position" p
  WHERE p."pssiName" = $1
    AND p."title" = $2
    AND NOT EXISTS (
      SELECT 1 FROM "account" a WHERE a."positionId" = p."id"
    )
  ORDER BY p."id" ASC
  LIMIT 1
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
 * должности, `stats` считает задачи держателя каждой должности, попавшей в
 * эти поддеревья, `totals` складывает их по корню, а собственные числа
 * запрошенной должности берутся из той же `stats` напрямую. Запрос на узел
 * означал бы сорок запросов на один экран.
 *
 * Свои цифры — отдельно от суммы: направление руководителя — это его люди, а
 * его собственные задачи — это он сам, и в справке о нём показываются именно
 * они. Логин здесь через LEFT JOIN: у кого логина нет, тот задач иметь не
 * может, но нули получить обязан — иначе на карточке он выглядел бы как тот,
 * чьи цифры не приехали.
 *
 * Задача принадлежит тому, КОМУ она выдана (`assigneeId`): метрика отвечает на
 * вопрос «сколько работы закрыл отдел», а не «сколько её отдел раздал».
 * Считаются и выключенные держатели: задача, выданная человеку в этом месяце,
 * не перестаёт быть работой отдела оттого, что он уволился.
 */
function subtreeTaskMetrics(includeSecondments: boolean): string {
  return `
  WITH RECURSIVE sub AS (
    SELECT p."id" AS "rootId", p."id" AS "nodeId"
    FROM "org_position" p
    WHERE p."id" = ANY($1::int[])
    UNION ALL
    SELECT s."rootId", c."id"
    FROM sub s
    JOIN "org_position" c ON c."parentId" = s."nodeId"
  ) CYCLE "nodeId" SET "isCycle" USING "cyclePath",
  ${includeSecondments ? `${secondmentCtes(5, 6)},` : ''}
  members AS (
    SELECT s."rootId", a."id" AS "accountId"
    FROM sub s JOIN "account" a ON a."positionId" = s."nodeId"
    WHERE NOT s."isCycle"
    ${
      includeSecondments
        ? `UNION
    SELECT s."rootId", a."id"
    FROM sub s JOIN unit_entries e ON e."id" = s."nodeId"
    JOIN seconded a ON a."secondedTo" = e."pssiName"
    WHERE NOT s."isCycle"`
        : ''
    }
  ),
  stats AS (
    SELECT a."positionId",
           count(t."id")::int AS "total",
           count(t."id") FILTER (WHERE t."status" = $4)::int AS "done"
    FROM "account" a
    LEFT ${LOGIN_JOIN}
    LEFT JOIN "task" t
      ON t."assigneeId" = u."id"
     AND t."createdAt" >= $2
     AND t."createdAt" < $3
    WHERE a."positionId" IN (SELECT "nodeId" FROM sub WHERE NOT "isCycle")
    GROUP BY a."positionId"
  ),
  totals AS (
    -- Считается по РАЗЛИЧНЫМ задачам, а не сложением собственных чисел
    -- должностей: на один логин могут смотреть две карточки (состояние,
    -- которое AccountsService умеет находить и откладывает на ручной
    -- разбор), и тогда одна задача числилась бы за каждой из них, а сумма
    -- по корню удвоила бы её. Собственных чисел должности это не касается:
    -- там задачи одного держателя.
    SELECT s."rootId" AS "positionId",
           count(DISTINCT t."id")::int AS "subtreeTotal",
           count(DISTINCT t."id") FILTER (WHERE t."status" = $4)::int
             AS "subtreeDone"
    FROM (SELECT DISTINCT "rootId" FROM sub WHERE NOT "isCycle") s
    LEFT JOIN members m ON m."rootId" = s."rootId"
    LEFT JOIN "account" a ON a."id" = m."accountId"
    LEFT ${LOGIN_JOIN}
    LEFT JOIN "task" t
      ON t."assigneeId" = u."id"
     AND t."createdAt" >= $2
     AND t."createdAt" < $3
    GROUP BY s."rootId"
  )
  SELECT tt."positionId",
         tt."subtreeTotal",
         tt."subtreeDone",
         COALESCE(own."total", 0)::int AS "ownTotal",
         COALESCE(own."done", 0)::int AS "ownDone"
  FROM totals tt
  LEFT JOIN stats own ON own."positionId" = tt."positionId"
`;
}

export const SUBTREE_TASK_METRICS_SQL = subtreeTaskMetrics(false);
export const SECONDMENT_TASK_METRICS_SQL = subtreeTaskMetrics(true);

/**
 * Замок на всё дерево должностей до конца транзакции.
 *
 * Ацикличность ограничением базы не выражается, её держит приложение — а
 * проверка и запись порознь ацикличности не держат: два переподчинения,
 * проверенные каждое по своей половине дерева, вместе замыкают кольцо.
 * Замок один на все правки иерархии, потому что круг может пройти через любые
 * её узлы, а не только через те две должности, что правятся сейчас.
 *
 * Номер произвольный, но постоянный: смысл замка — в том, что его берут все
 * правящие иерархию и никто больше. Записан без разделителей разрядов: их
 * понимает только PostgreSQL 16 и новее, а от версии лексера здесь ничего
 * зависеть не должно.
 */
export const LOCK_ORG_TREE_SQL = `SELECT pg_advisory_xact_lock(778120001)`;

/**
 * Должность под замком до конца транзакции — вместе с полями для журнала.
 *
 * `FOR UPDATE` конфликтует с разделяемым замком, который берёт на этой же
 * строке проверка внешнего ключа при `UPDATE account SET "positionId"`.
 * Поэтому, пока идёт удаление, сесть на место нельзя: иначе проверка
 * «держателей нет» успела бы ответить до посадки, а `ON DELETE SET NULL`
 * молча снял бы человека с должности.
 */
export const LOCK_POSITION_SQL = `
  SELECT p."id", p."title", p."pssiName"
  FROM "org_position" p
  WHERE p."id" = $1::int
  FOR UPDATE
`;

/** Сотрудники, которых в дереве нет: должность в карточке не проставлена. */
export const UNPLACED_SQL = `
  SELECT a."id", a."fullName", a."pssiName"
  FROM "account" a
  WHERE a."positionId" IS NULL AND a."isActive"
  ORDER BY a."fullName" ASC NULLS LAST, a."id" ASC
`;

/**
 * Замок на пару «кто дёргает — кого» до конца транзакции.
 *
 * Проверка паузы и запись в журнал порознь паузы не держат: два нажатия
 * подряд читают журнал раньше, чем хоть одно в него записало, и человек
 * получает два одинаковых сообщения — ровно то, ради чего пауза заведена.
 * Замок на пару, а не на всю таблицу: разные пары друг другу не мешают.
 */
export const LOCK_NUDGE_PAIR_SQL = `SELECT pg_advisory_xact_lock($1::int, $2::int)`;

/** Когда эта пара общалась в последний раз — основание для паузы. */
export const LAST_NUDGE_SQL = `
  SELECT n."sentAt"
  FROM "org_nudge" n
  WHERE n."senderAccountId" = $1 AND n."recipientAccountId" = $2
  ORDER BY n."sentAt" DESC
  LIMIT 1
`;
