import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { OrgNodeStatus, StatusThresholds } from './status'

/**
 * Пара «сделано / всего».
 *
 * Объявлена здесь, а не взята из `entities/org`, намеренно: ядро дерева не
 * знает ни про задачи, ни про сотрудников — ему нужны два числа, чтобы
 * посчитать долю. Связав его с доменным типом, мы получили бы компонент,
 * который нельзя показать ни с какими другими цифрами.
 */
export interface TaskCount {
  done: number
  total: number
}

/**
 * Что карточкам по умолчанию нужно знать про должность и людей на ней.
 *
 * Узел дерева — должность, но карточка — человек: на «Специалисте» стоят
 * трое, и это три карточки стопкой под одной подписью, а не список имён в
 * одной. Пустой список держателей — вакансия, одна карточка пунктиром.
 *
 * Ровно подмножество узла оргструктуры с сервера, объявленное отдельно: ядро
 * дерева остаётся общим (`OrgTree<T>`), а карточки — те, что нужны этим трём
 * страницам. Контейнер связывает одно с другим свойством `cardOf`, и связь
 * видна в типах, а не держится на приведении.
 */
export interface OrgCardData {
  id: number
  title: string
  pssiName: string
  /** Пустой список — вакансия: место есть, человека на нём нет. */
  holders: readonly OrgCardHolder[]
}

export interface OrgCardHolder {
  id: number
  fullName: string | null
  username: string | null
  /** Подразделение человека на сегодня — может отличаться от подразделения должности. */
  pssiName: string
  roleName: string | null
  hasAvatar: boolean
  updatedAt: string
  isActive: boolean
  /**
   * Задачи самого человека, если страница их считает.
   *
   * `null` — ещё не приехали, `undefined` — на этой странице не считаются.
   * На должности с одним человеком карточка показывает цифры узла (всё его
   * направление), с несколькими — у каждого свои, а направление — в подписи
   * стопки.
   */
  metrics?: TaskCount | null
}

/** Узел, каким его принимает дерево. Всё доменное лежит в `data`. */
export interface OrgTreeNode<T> {
  id: number
  /** `null` — корень. Ссылка на незагруженный узел тоже даёт корень. */
  parentId: number | null
  data: T
  /**
   * Сколько у узла подчинённых, если это известно.
   *
   * Отдельно от загруженных детей: при ленивой подгрузке до первого раскрытия
   * детей нет вовсе, а кнопку показать уже надо. `undefined` — «неизвестно»,
   * и тогда наличие кнопки решают загруженные дети.
   */
  childCount?: number
  metrics?: TaskCount | null
}

export type OrgTreeMode = 'readonly' | 'editable'

/**
 * С чего начинать: всё свёрнуто, раскрыты корни, раскрыто всё дерево или
 * названные узлы.
 */
export type InitialExpansion = 'none' | 'roots' | 'all' | readonly number[]

export interface ActionConfirm {
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  /** Красит кнопку подтверждения как необратимое действие. */
  destructive?: boolean
}

/**
 * Состояние узла — всё, что известно про него дереву.
 *
 * Отдельно от `OrgNodeContext` не ради красоты: условия видимости действия
 * получают именно его, и поэтому действие не может зависеть от списка
 * действий. Иначе список пришлось бы вычислять, уже имея список.
 */
export interface OrgNodeState<T> {
  node: OrgTreeNode<T>
  data: T
  /** Глубина от корня показываемого дерева; у корня — 0. */
  depth: number
  status: OrgNodeStatus
  mode: OrgTreeMode
  expanded: boolean
  /** Идёт ли подгрузка детей этого узла. */
  loading: boolean
  /** Подгрузка детей закончилась ошибкой — показывается «Повторить». */
  loadError: boolean
  hasChildren: boolean
  /** Число подчинённых, если известно; `null` — неизвестно. */
  childCount: number | null
  /** Загруженные дети — те, что дерево может показать прямо сейчас. */
  children: readonly OrgTreeNode<T>[]
  toggle: () => void
  retry: () => void
  /** Показать поддерево этого узла целым экраном. */
  focusSubtree: () => void
  /** Оценить любые цифры по порогам дерева — для карточек людей в стопке. */
  rate: (metrics: TaskCount | null | undefined) => OrgNodeStatus
}

/** Действие узла, уже разобранное для показа. */
export interface ResolvedAction {
  id: string
  label: string
  icon?: LucideIcon
  /** Чья карточка показывает пункт; `null` — каждая карточка узла. */
  holderId: number | null
  disabled: boolean
  /** Почему недоступно — в подсказке; `null`, если доступно. */
  disabledReason: string | null
  /** Обработчик ещё выполняется: кнопка неактивна и показывает спиннер. */
  running: boolean
  confirm: ActionConfirm | null
  run: () => void
}

/** То, что приходит в render-props. */
export interface OrgNodeContext<T> extends OrgNodeState<T> {
  /** Уже отфильтрованы по видимости и разобраны. */
  actions: readonly ResolvedAction[]
}

export interface OrgNodeAction<T> {
  id: string
  label: (state: OrgNodeState<T>) => string
  icon?: LucideIcon
  /**
   * Чьё это действие. С `holderId` пункт попадает в меню карточки этого
   * человека — «Оповестить» пишут ему, а не должности. Без него пункт есть в
   * меню каждой карточки узла: это действие над самой должностью.
   */
  holderId?: number
  /** Нет — действия не будет в списке вовсе. По умолчанию видно всегда. */
  isVisible?: (state: OrgNodeState<T>) => boolean
  /**
   * Недоступно. `{ reason }` — недоступно с объяснением: кнопка, погасшая
   * без причины, читается как поломка.
   */
  isDisabled?: (state: OrgNodeState<T>) => boolean | { reason: string }
  /** Спросить подтверждение перед запуском. */
  confirm?: (state: OrgNodeState<T>) => ActionConfirm
  run: (state: OrgNodeState<T>) => Promise<void>
}

export interface OrgBreadcrumb<T> {
  node: OrgTreeNode<T>
  data: T
  /** Перейти к этому узлу как к новому корню показа. */
  focus: () => void
}

export interface OrgBreadcrumbContext<T> {
  /** От настоящего корня к текущему — включая сам текущий узел. */
  trail: readonly OrgBreadcrumb<T>[]
  /** Вернуться ко всему дереву. */
  reset: () => void
}

export interface OrgTreeProps<T> {
  /** Плоский список загруженных узлов — дерево строится внутри. */
  nodes: readonly OrgTreeNode<T>[]
  mode?: OrgTreeMode

  /** Управляемое раскрытие. Без него дерево держит состояние само. */
  expandedIds?: ReadonlySet<number>
  onExpandedChange?: (ids: ReadonlySet<number>) => void
  defaultExpanded?: InitialExpansion

  /** Вызывается при первом раскрытии узла. Ошибка включает «Повторить». */
  onLoadChildren?: (nodeId: number) => Promise<void>
  loadingIds?: ReadonlySet<number>
  errorIds?: ReadonlySet<number>

  thresholds?: StatusThresholds
  /** Свой расчёт статуса вместо порогов. */
  getStatus?: (node: OrgTreeNode<T>) => OrgNodeStatus

  /** Показать поддерево этого узла. `null` — всё дерево. */
  focusId?: number | null
  onFocusChange?: (id: number | null) => void
  renderBreadcrumb?: (context: OrgBreadcrumbContext<T>) => ReactNode

  /**
   * Действия узла — списком или функцией от состояния узла.
   *
   * Функция нужна там, где действий столько, сколько людей на должности:
   * «Оповестить» пишут человеку, а не должности, и у должности с двумя
   * держателями пунктов два. Список сам по себе этого выразить не может.
   */
  actions?:
    | readonly OrgNodeAction<T>[]
    | ((state: OrgNodeState<T>) => readonly OrgNodeAction<T>[])
  /** Содержимое узла целиком. Без него — карточки по умолчанию. */
  renderNode?: (context: OrgNodeContext<T>) => ReactNode
  /**
   * Только блок действий внутри карточки по умолчанию — по одному на карточку.
   * `holder` — чья это карточка; `null` — карточка вакансии.
   */
  renderActions?: (
    context: OrgNodeContext<T>,
    holder: OrgCardHolder | null,
  ) => ReactNode
  /**
   * Дополнительные строки справки, всплывающей при наведении на человека.
   *
   * Выводятся парами `<dt>` / `<dd>` после стандартных — роль, Instagram и
   * задачи ядро знает само. Слот нужен тому, что ядру взять неоткуда:
   * контакты сотрудника лежат в другом запросе и за другим правом, а дерево
   * про запросы не знает вовсе. Второй аргумент — чья это справка.
   */
  renderExtraDetails?: (
    context: OrgNodeContext<T>,
    holder: OrgCardHolder,
  ) => ReactNode

  /** Порядок детей. По умолчанию — по подписи узла. */
  sortChildren?: (a: OrgTreeNode<T>, b: OrgTreeNode<T>) => number
  /** Подпись узла для сортировки и для чтения с экрана. */
  labelOf: (node: OrgTreeNode<T>) => string | null
  /** Enter на узле или нажатие на карточку. */
  onActivate?: (context: OrgNodeContext<T>) => void

  emptyState?: ReactNode
  /** Доступное имя дерева для чтения с экрана. */
  ariaLabel: string
  className?: string
}
