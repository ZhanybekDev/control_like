import { useMemo, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  totalsOf,
  useDeleteOrgUnit,
  useOrgUnits,
  useTerritorialUnits,
  useUpdateOrgUnit,
  type OrgUnit,
} from '@/entities/org'
import { localizedName, useNameLabels } from '@/entities/config-option'
import { useHasPermission } from '@/entities/session'
import { cn } from '@/shared/lib'
import { Button } from '@/shared/ui'
import {
  OrgNodeActions,
  OrgTree,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { dropIndex, reorderRow } from '../model/row-order'
import { OrgPeopleSheet, type PeopleView } from './org-people-sheet'
import { UnitDialog } from './unit-dialog'

/** Узлы ПССИ и областей живут в своём диапазоне id — не пересечься с блоками. */
const REGION_BASE = 1_000_000
const PSSI_BASE = 2_000_000

type ChartItem =
  /** `title` — название блока на языке сайта; `unit.name` — исходное. */
  | { kind: 'unit'; unit: OrgUnit; title: string; total: number }
  | { kind: 'region'; name: string; total: number }
  | { kind: 'pssi'; id: number; name: string; total: number }

/** Блок, который сейчас тянут за ручку по его ряду. */
type Dragging = {
  unitId: number
  /** Где нажали, в пикселях экрана. */
  startX: number
  /** Насколько уже сдвинули, в пикселях экрана. */
  dx: number
  /** Масштаб полотна: экранный сдвиг делится на него, чтобы блок шёл за рукой. */
  scale: number
  /** Место в ряду, куда блок встанет, если отпустить сейчас. */
  to: number
}

/** Ручка перетаскивания блока: обработчики жеста. */
type DragHandle = Pick<
  React.ComponentProps<'button'>,
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'
>

/** Карточка блока на экране — по ней меряют, куда его тащат. */
const cardOf = (id: number): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-unit-id="${id}"]`)

/** Диалог блока: новый под кем-то или правка существующего. */
export type UnitEditing = { unit: OrgUnit | null; parentId: number | null }

/**
 * Оргструктура из блоков-подразделений, сверху вниз — как схема в приказе.
 *
 * Блок — название подразделения и штат: «11 (6)» — всего с подчинёнными
 * блоками и в самом блоке. У блока руководства с одним человеком — его имя.
 * Подчинённые одного блока стоят в один ряд, на одном уровне: чем ниже
 * блок, тем ниже звание (решение владельца, 2026-11-13; прежний столбик для
 * блоков без подчинённых снят). «Территориальные
 * подразделения» раскрываются в области и ПССИ из «Конфигурации».
 *
 * Нажатие на блок или ПССИ — люди в нём. Схему правит `configuration.manage`
 * (меню блока), людей в блоки ставит `accounts.manage` (в списке людей).
 * Место в ряду меняют ручкой слева на блоке — тянут влево или вправо — или
 * пунктами «левее/правее» в меню (с клавиатуры).
 */
export function UnitChart({
  editing,
  onEditingChange,
}: {
  editing: UnitEditing | null
  onEditingChange: (editing: UnitEditing | null) => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const canManage = useHasPermission('configuration.manage')
  const canAssign = useHasPermission('accounts.manage')
  const unitsQuery = useOrgUnits()
  const territorialQuery = useTerritorialUnits()
  const update = useUpdateOrgUnit()
  const remove = useDeleteOrgUnit()
  const [people, setPeople] = useState<PeopleView | null>(null)
  const [dragging, setDragging] = useState<Dragging | null>(null)

  const units = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data])
  const territorial = useMemo(
    () => territorialQuery.data ?? [],
    [territorialQuery.data],
  )

  const nodes = useMemo<OrgTreeNode<ChartItem>[]>(() => {
    const totals = totalsOf(units, territorial)
    const ids = new Set(units.map((unit) => unit.id))
    const result: OrgTreeNode<ChartItem>[] = units.map((unit) => ({
      id: unit.id,
      parentId:
        unit.parentId !== null && ids.has(unit.parentId) ? unit.parentId : null,
      data: {
        kind: 'unit',
        unit,
        title: localizedName(unit.name, unit, names.language),
        total: totals.get(unit.id) ?? 0,
      },
    }))
    const host = units.find((unit) => unit.kind === 'territorial')
    if (host === undefined) return result
    const regions = new Map<number, { name: string; total: number }>()
    for (const pssi of territorial) {
      const key = pssi.regionId ?? 0
      const region = regions.get(key) ?? {
        name: pssi.regionName ? names.region(pssi.regionName) : t('orgUnits.noRegion'),
        total: 0,
      }
      region.total += pssi.count
      regions.set(key, region)
      result.push({
        id: PSSI_BASE + pssi.id,
        parentId: REGION_BASE + key,
        data: { kind: 'pssi', id: pssi.id, name: names.subdivision(pssi.name), total: pssi.count },
      })
    }
    for (const [key, region] of regions) {
      result.push({
        id: REGION_BASE + key,
        parentId: host.id,
        data: { kind: 'region', name: region.name, total: region.total },
      })
    }
    return result
  }, [units, territorial, t, names])

  // Схема приказа раскрыта сразу; 56 ПССИ — только по нажатию.
  const expanded = useMemo(
    () =>
      units.filter((unit) => unit.kind !== 'territorial').map((unit) => unit.id),
    [units],
  )

  const order = (
    a: OrgTreeNode<ChartItem>,
    b: OrgTreeNode<ChartItem>,
  ): number => {
    if (a.data.kind === 'unit' && b.data.kind === 'unit') {
      return a.data.unit.sortOrder - b.data.unit.sortOrder || a.id - b.id
    }
    return labelOf(a).localeCompare(labelOf(b), 'ru')
  }

  const byOrder = (a: OrgUnit, b: OrgUnit): number =>
    a.sortOrder - b.sortOrder || a.id - b.id

  /** Соседи блока по ряду, по порядку. */
  const groupOf = (unit: OrgUnit): OrgUnit[] =>
    units.filter((other) => other.parentId === unit.parentId).sort(byOrder)

  /** Поставить блок на место `to` в его ряду; порядок ряда — подряд с нуля. */
  const move = async (unit: OrgUnit, to: number): Promise<void> => {
    const reordered = reorderRow(groupOf(unit), unit.id, to)
    for (const [index, sibling] of reordered.entries()) {
      if (sibling.sortOrder !== index) {
        await update.mutateAsync({ id: sibling.id, sortOrder: index })
      }
    }
  }

  /** Сдвиг блока на одно место в ряду — левее/правее. */
  const shift = async (unit: OrgUnit, step: -1 | 1): Promise<void> => {
    const group = groupOf(unit)
    const to = group.findIndex((other) => other.id === unit.id) + step
    if (to < 0 || to >= group.length) return
    await move(unit, to)
  }

  /** Центры соседей блока по ряду (без него самого) на экране, слева направо. */
  const neighbourCenters = (unit: OrgUnit): number[] =>
    groupOf(unit)
      .filter((other) => other.id !== unit.id)
      .flatMap((other) => {
        const card = cardOf(other.id)
        if (card === null) return []
        const rect = card.getBoundingClientRect()
        return [(rect.left + rect.right) / 2]
      })

  /**
   * Перетаскивание по ряду: блок едет за рукой только по горизонтали, а
   * отпущенный встаёт между соседями, между которыми его отпустили. Полотно
   * под ручкой не панорамируется (`data-no-pan`).
   */
  const dragHandle = (unit: OrgUnit): DragHandle => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      const card = cardOf(unit.id)
      const scale =
        card !== null && card.offsetWidth > 0
          ? card.getBoundingClientRect().width / card.offsetWidth
          : 1
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging({
        unitId: unit.id,
        startX: event.clientX,
        dx: 0,
        scale,
        to: groupOf(unit).findIndex((other) => other.id === unit.id),
      })
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (dragging?.unitId !== unit.id) return
      setDragging({
        ...dragging,
        dx: event.clientX - dragging.startX,
        to: dropIndex(neighbourCenters(unit), event.clientX),
      })
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      if (dragging?.unitId !== unit.id) return
      setDragging(null)
      const at = groupOf(unit).findIndex((other) => other.id === unit.id)
      const to = dropIndex(neighbourCenters(unit), event.clientX)
      if (to !== at) void move(unit, to)
    },
    onPointerCancel: () => setDragging(null),
  })

  /** Куда встанет перетаскиваемый блок: черта слева или справа от соседа. */
  const dropMark = (unit: OrgUnit): 'left' | 'right' | null => {
    if (dragging === null || dragging.unitId === unit.id) return null
    const moving = units.find((other) => other.id === dragging.unitId)
    if (moving === undefined || moving.parentId !== unit.parentId) return null
    const others = groupOf(moving).filter((other) => other.id !== moving.id)
    const at = groupOf(moving).findIndex((other) => other.id === moving.id)
    if (dragging.to === at) return null
    if (dragging.to < others.length) {
      return others[dragging.to].id === unit.id ? 'left' : null
    }
    return others[others.length - 1]?.id === unit.id ? 'right' : null
  }

  const actions = (
    state: { data: ChartItem },
  ): readonly OrgNodeAction<ChartItem>[] => {
    if (!canManage || state.data.kind !== 'unit') return []
    const unit = state.data.unit
    const territorialHost = unit.kind === 'territorial'
    const list: OrgNodeAction<ChartItem>[] = []
    if (!territorialHost) {
      list.push({
        id: 'add-child',
        icon: Plus,
        label: () => t('orgUnits.addChild'),
        run: () => {
          onEditingChange({ unit: null, parentId: unit.id })
          return Promise.resolve()
        },
      })
    }
    list.push(
      {
        id: 'edit',
        icon: Pencil,
        label: () => t('orgUnits.edit'),
        run: () => {
          onEditingChange({ unit, parentId: unit.parentId })
          return Promise.resolve()
        },
      },
    )
    // Пункт сдвига есть, только когда сдвигать есть куда: крайнему в ряду
    // некуда влево, одинокому — никуда.
    const group = groupOf(unit)
    const at = group.findIndex((other) => other.id === unit.id)
    if (at > 0) {
      list.push({
        id: 'move-back',
        icon: ArrowLeft,
        label: () => t('orgUnits.moveLeft'),
        run: () => shift(unit, -1),
      })
    }
    if (at >= 0 && at < group.length - 1) {
      list.push({
        id: 'move-forward',
        icon: ArrowRight,
        label: () => t('orgUnits.moveRight'),
        run: () => shift(unit, 1),
      })
    }
    if (!territorialHost) {
      list.push({
        id: 'delete',
        icon: Trash2,
        label: () => t('orgUnits.delete'),
        confirm: () => ({
          title: t('orgUnits.deleteTitle', { name: localizedName(unit.name, unit, names.language) }),
          description: t('orgUnits.deleteDescription'),
          confirmLabel: t('orgUnits.delete'),
          destructive: true,
        }),
        run: () => remove.mutateAsync(unit.id),
      })
    }
    return list
  }

  const activate = (context: OrgNodeContext<ChartItem>): void => {
    const item = context.data
    if (item.kind === 'unit' && item.unit.kind !== 'territorial') {
      setPeople({
        mode: 'target',
        target: { kind: 'unit', id: item.unit.id },
        title: item.title,
        editable: true,
      })
    } else if (item.kind === 'pssi') {
      setPeople({
        mode: 'target',
        target: { kind: 'subdivision', id: item.id },
        title: item.name,
        editable: false,
      })
    } else {
      context.toggle()
    }
  }

  if (unitsQuery.isPending || territorialQuery.isPending) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  const error = unitsQuery.error ?? territorialQuery.error
  if (error) {
    return <p className="text-sm text-destructive">{error.message}</p>
  }

  return (
    <>
      {remove.error || update.error ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {(remove.error ?? update.error)?.message}
        </p>
      ) : null}
      <OrgTree<ChartItem>
        layout="canvas"
        nodes={nodes}
        ariaLabel={t('org.title')}
        defaultExpanded={expanded}
        sortChildren={order}
        labelOf={labelOf}
        actions={actions}
        onActivate={activate}
        emptyState={
          <p className="text-sm text-muted-foreground">{t('orgUnits.empty')}</p>
        }
        renderNode={(context) => {
          const item = context.data
          if (item.kind !== 'unit') return <UnitCard context={context} />
          const draggable = canManage && groupOf(item.unit).length > 1
          return (
            <UnitCard
              context={context}
              handle={draggable ? dragHandle(item.unit) : undefined}
              offset={
                dragging?.unitId === item.unit.id
                  ? dragging.dx / dragging.scale
                  : null
              }
              mark={dropMark(item.unit)}
            />
          )
        }}
      />

      <OrgPeopleSheet
        view={people}
        canAssign={canAssign}
        canCompose={canManage}
        onClose={() => setPeople(null)}
      />

      {canManage && editing !== null ? (
        <UnitDialog
          key={`${editing.unit?.id ?? 'new'}-${editing.parentId ?? 'top'}`}
          units={units}
          unit={editing.unit}
          parentId={editing.parentId}
          open
          onOpenChange={(open) => {
            if (!open) onEditingChange(null)
          }}
        />
      ) : null}
    </>
  )
}

function labelOf(node: OrgTreeNode<ChartItem>): string {
  return node.data.kind === 'unit' ? node.data.title : node.data.name
}

/** Карточка блока: как на схеме приказа — название, имя руководителя, штат. */
function UnitCard({
  context,
  handle,
  offset = null,
  mark = null,
}: {
  context: OrgNodeContext<ChartItem>
  /** Ручка перетаскивания по ряду; нет — блок не двигают. */
  handle?: DragHandle
  /** Блок тянут: сдвиг по горизонтали в координатах полотна. */
  offset?: number | null
  /** Сюда встанет перетаскиваемый сосед — черта с этой стороны. */
  mark?: 'left' | 'right' | null
}) {
  const { t } = useTranslation()
  const { data, hasChildren, expanded, toggle } = context
  const name = data.kind === 'unit' ? data.title : data.name
  const own = data.kind === 'unit' ? data.unit.ownCount : data.total
  const holder = data.kind === 'unit' ? data.unit.holderName : null
  const quota = data.kind === 'unit' ? data.unit.staffQuota : null
  const leadership = data.kind === 'unit' && data.unit.kind === 'leadership'
  const Icon = data.kind === 'region' ? MapPin : data.kind === 'pssi' ? Building2 : null

  // Подпись должности и человек — раздельно: длинное «Директор — Главный
  // судебный исполнитель…» мелко сверху, руководитель с инициалами — ниже,
  // за чертой. Кнопки — в строке подписи, имя занимает всю ширину блока.
  const titleOnly = leadership && holder !== null
  return (
    <div
      data-unit-id={data.kind === 'unit' ? data.unit.id : undefined}
      className={cn(
        'relative flex flex-col rounded-lg border bg-card px-3 py-2.5 shadow-sm',
        leadership ? 'w-72 border-foreground/40' : 'w-64',
        offset !== null && 'z-10 shadow-lg ring-2 ring-primary',
      )}
      style={
        offset === null ? undefined : { transform: `translateX(${offset}px)` }
      }
      title={
        quota === null
          ? undefined
          : t('orgUnits.quotaHint', { total: data.total, own, quota })
      }
    >
      {mark ? (
        <span
          aria-hidden
          className={cn(
            'absolute inset-y-0 w-1 rounded-full bg-primary',
            mark === 'left' ? '-left-3' : '-right-3',
          )}
        />
      ) : null}
      <div className="flex items-start gap-1.5">
        {handle ? (
          <button
            type="button"
            data-no-pan=""
            aria-label={t('orgUnits.dragHandle', { name })}
            title={t('orgUnits.dragHint')}
            className="-ml-1.5 mt-0.5 shrink-0 cursor-grab touch-none rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
            {...handle}
          >
            <GripVertical aria-hidden className="size-4" />
          </button>
        ) : null}
        {Icon ? (
          <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        ) : null}
        <p
          className={cn(
            'min-w-0 flex-1 break-words leading-snug',
            titleOnly
              ? 'pt-0.5 text-xs font-medium text-muted-foreground'
              : leadership
                ? 'text-sm font-semibold'
                : 'text-sm font-medium',
          )}
        >
          {name}
        </p>
        {context.actions.length > 0 || hasChildren ? (
          <div className="-mr-1.5 -mt-1 flex shrink-0 items-center">
            {context.actions.length > 0 ? (
              <OrgNodeActions actions={context.actions} label={name} />
            ) : null}
            {hasChildren ? (
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={t(expanded ? 'orgUnits.collapse' : 'orgUnits.expand', {
                  name,
                })}
                aria-expanded={expanded}
                onClick={(event) => {
                  event.stopPropagation()
                  toggle()
                }}
              >
                {expanded ? <ChevronUp /> : <ChevronDown />}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {holder !== null ? (
        <div
          role="group"
          aria-label={t('orgUnits.holderLabel', { name: holder })}
          className="mt-2 flex items-center gap-2.5 border-t pt-2"
        >
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
          >
            {initialsOf(holder)}
          </span>
          <span className="min-w-0 break-words text-sm font-semibold leading-snug">
            {holder}
          </span>
        </div>
      ) : null}
      {/* У руководства числа нет — как на схеме приказа: имя важнее, а
          «467 человек» под замом — это вся его ветка, а не он. «(N в
          самом)» — только у подразделения, где свои люди и люди
          подчинённых отделов различаются. */}
      {leadership ? null : (
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
          {data.kind === 'unit' &&
          data.unit.kind === 'unit' &&
          own > 0 &&
          data.total !== own
            ? t('orgUnits.peopleWithOwn', { count: data.total, own })
            : t('orgUnits.people', { count: data.total })}
        </p>
      )}
    </div>
  )
}

/** Инициалы для кружка руководителя: «Айбашев Таалайбек» → «АТ». */
function initialsOf(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toLocaleUpperCase('ru'))
    .join('')
}
