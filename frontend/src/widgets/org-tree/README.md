# OrgTree — дерево оргструктуры

Один компонент на три страницы. Логика в хуке `useOrgTree`, разметка в `OrgTree`,
содержимое узла и блок действий переопределяются render-props. Ядро ничего не знает
об API: оно принимает плоский список и строит дерево само.

## Минимальный пример

```tsx
import { OrgTree } from '@/widgets/org-tree'
import { useOrgTree, type OrgNode } from '@/entities/org'

const { data } = useOrgTree()

<OrgTree<OrgNode>
  nodes={(data ?? []).map((node) => ({
    id: node.id,
    parentId: node.managerId,
    data: node,
    childCount: node.childCount,
  }))}
  ariaLabel="Оргструктура"
  labelOf={(node) => node.data.fullName}
  cardOf={(node) => node.data}
  defaultExpanded="all"
/>
```

`labelOf` обязателен: по нему сортируются братья и его читает программа чтения с
экрана. `cardOf` включает карточку по умолчанию — аватар, имя, должность, роль,
прогресс и значок статуса. Без него узел покажет одну подпись; со своим `renderNode`
карточка не используется вовсе.

## Действия

```tsx
<OrgTree<OrgNode>
  actions={[
    {
      id: 'nudge',
      icon: Send,
      label: () => 'Оповестить',
      isVisible: (state) => (state.node.metrics?.total ?? 0) > (state.node.metrics?.done ?? 0),
      isDisabled: (state) => (blocked(state.node.id) ? { reason: 'Уже писали' } : false),
      confirm: (state) => ({
        title: 'Отправить оповещение?',
        description: `${state.data.fullName} получит сообщение в Telegram.`,
        confirmLabel: 'Оповестить',
      }),
      run: (state) => send(state.node.id),
    },
  ]}
/>
```

Пока `run` выполняется, пункт неактивен и показывает спиннер. `confirm` открывает
`AlertDialog` — подтверждение описывается данными, а не разметкой, поэтому новое
действие не может остаться без него по недосмотру.

## Ленивая подгрузка

```tsx
<OrgTree<OrgNode>
  expandedIds={expanded}
  onExpandedChange={setExpanded}
  onLoadChildren={(id) => queryClient.refetchQueries({ queryKey: orgKeys.children(id) })}
  loadingIds={loadingIds}
  errorIds={errorIds}
/>
```

`onLoadChildren` зовётся при **первом** раскрытии узла и по кнопке «Повторить».
Свернуть и развернуть обратно — не повод спрашивать сервер заново. Во время
загрузки в карточке показывается skeleton, при ошибке — «Повторить». Сами
состояния дерево ведёт по обещанию, которое получило; `loadingIds` / `errorIds`
их дополняют, если контейнер начал загрузку сам (так делает `MonitorTree` — там
уровни грузит `useQueries`).

## Статусы

`thresholds={{ warning: 0.85, danger: 0.6 }}` — доли закрытых задач; читаются как
«ниже этой доли». Либо `getStatus` со своим расчётом. `neutral` — не «всё хорошо»,
а «мерить нечего»: метрик нет или задач за период не было. Статус показан
обводкой **и** значком, не только цветом.

## Показ поддерева

`focusId` / `onFocusChange` показывают дерево от заданного узла; над ним рисуются
хлебные крошки до настоящего корня (по загруженным узлам) и кнопка «Всё дерево».
Без `focusId` дерево ведёт это состояние само — `focusSubtree()` есть в контексте
каждого узла.

## Клавиатура

Шаблон `tree` из WAI-ARIA: роли `tree` / `treeitem` / `group`, `aria-expanded`,
`aria-level`, `aria-posinset`, `aria-setsize`, блуждающий tabindex (в обходе Tab —
ровно один узел на всё дерево).

| Клавиша | Действие |
|---|---|
| ↑ / ↓ | Предыдущий / следующий **видимый** узел (свёрнутая ветка пропускается целиком) |
| → | Раскрыть узел; если уже раскрыт — перейти к первому ребёнку |
| ← | Свернуть узел; если уже свёрнут — перейти к родителю |
| Home / End | Первый / последний видимый узел |
| Enter, Пробел | `onActivate`, а без него — раскрыть узел |

## Что нужно от бэкенда

| Маршрут | Право | Зачем |
|---|---|---|
| `GET /api/org/tree` | любой авторизованный | Всё дерево разом — онбординг и кадры |
| `GET /api/org/children?parentId=` | любой авторизованный | Один уровень; без параметра — корни |
| `GET /api/org/metrics?nodeIds=&month=` | `org.view` | Задачи за месяц: свои и по всему поддереву |
| `PATCH /api/org/:id/manager` | `org.manage` | Смена руководителя; 409 — круг в иерархии |
| `POST /api/org/:id/nudge` | `org.notify` | Сообщение в Telegram; 429 — пауза, 422 — нет Telegram |

Обвязка — в `@/entities/org` (`useOrgTree`, `useOrgRoots`, `useOrgMetrics`,
`useSetManager`, `useNudgeManager`, разбор отказов в `lib/nudge-error.ts`).

## Контейнеры

| Файл | Роль |
|---|---|
| `pages/org/ui/onboarding-tree.tsx` | Только чтение, без метрик, поповер с должностью, подразделением и контактами |
| `pages/org/ui/hr-tree.tsx` | Редактирование: «Сменить руководителя» по праву `org.manage` |
| `pages/org/ui/monitor-tree.tsx` | Метрики, пороги, ленивые уровни, «Оповестить» с паузой |

Пороги мониторинга — `pages/org/ui/thresholds.ts`.
