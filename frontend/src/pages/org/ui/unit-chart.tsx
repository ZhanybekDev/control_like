import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building2,
  ChevronDown,
  ChevronUp,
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
import { OrgPeopleSheet, type PeopleView } from './org-people-sheet'
import { UnitDialog } from './unit-dialog'

/** Узлы ПССИ и областей живут в своём диапазоне id — не пересечься с блоками. */
const REGION_BASE = 1_000_000
const PSSI_BASE = 2_000_000

type ChartItem =
  | { kind: 'unit'; unit: OrgUnit; total: number }
  | { kind: 'region'; name: string; total: number }
  | { kind: 'pssi'; id: number; name: string; total: number }

/** Диалог блока: новый под кем-то или правка существующего. */
export type UnitEditing = { unit: OrgUnit | null; parentId: number | null }

/**
 * Оргструктура из блоков-подразделений, сверху вниз — как схема в приказе.
 *
 * Блок — название подразделения и штат: «11 (6)» — всего с подчинёнными
 * блоками и в самом блоке. У блока руководства с одним человеком — его имя.
 * Подчинённые без своих подчинённых встают столбиком посередине ряда,
 * блоки с подчинёнными — в ряд (`stackLeaves`). «Территориальные
 * подразделения» раскрываются в области и ПССИ из «Конфигурации».
 *
 * Нажатие на блок или ПССИ — люди в нём. Схему правит `configuration.manage`
 * (меню блока), людей в блоки ставит `accounts.manage` (в списке людей).
 */
export function UnitChart({
  editing,
  onEditingChange,
}: {
  editing: UnitEditing | null
  onEditingChange: (editing: UnitEditing | null) => void
}) {
  const { t } = useTranslation()
  const canManage = useHasPermission('configuration.manage')
  const canAssign = useHasPermission('accounts.manage')
  const unitsQuery = useOrgUnits()
  const territorialQuery = useTerritorialUnits()
  const update = useUpdateOrgUnit()
  const remove = useDeleteOrgUnit()
  const [people, setPeople] = useState<PeopleView | null>(null)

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
      data: { kind: 'unit', unit, total: totals.get(unit.id) ?? 0 },
    }))
    const host = units.find((unit) => unit.kind === 'territorial')
    if (host === undefined) return result
    const regions = new Map<number, { name: string; total: number }>()
    for (const pssi of territorial) {
      const key = pssi.regionId ?? 0
      const region = regions.get(key) ?? {
        name: pssi.regionName ?? t('orgUnits.noRegion'),
        total: 0,
      }
      region.total += pssi.count
      regions.set(key, region)
      result.push({
        id: PSSI_BASE + pssi.id,
        parentId: REGION_BASE + key,
        data: { kind: 'pssi', id: pssi.id, name: pssi.name, total: pssi.count },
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
  }, [units, territorial, t])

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

  /**
   * В столбике ли блок: у него нет своих подчинённых. Так же решает раскладка
   * (`stackLeaves`): листья — столбиком, ветки — в ряд. Территориальный блок
   * — ветка: под ним области.
   */
  const inColumn = (unit: OrgUnit): boolean =>
    unit.kind !== 'territorial' &&
    !units.some((other) => other.parentId === unit.id)

  const byOrder = (a: OrgUnit, b: OrgUnit): number =>
    a.sortOrder - b.sortOrder || a.id - b.id

  /** Соседи блока в его же группе — в ряду или в столбике, по порядку. */
  const groupOf = (unit: OrgUnit): OrgUnit[] =>
    units
      .filter(
        (other) =>
          other.parentId === unit.parentId &&
          inColumn(other) === inColumn(unit),
      )
      .sort(byOrder)

  /**
   * Сдвиг блока на одно место в его группе: в ряду — левее/правее, в
   * столбике — выше/ниже. Меняется местами только с соседом из той же
   * группы: обмен со столбиком, когда блок стоит в ряду, на схеме ничего не
   * сдвигал бы. Потом порядок всех братьев перенумеровывается подряд.
   */
  const shift = async (unit: OrgUnit, step: -1 | 1): Promise<void> => {
    const group = groupOf(unit)
    const at = group.findIndex((other) => other.id === unit.id)
    const to = at + step
    if (to < 0 || to >= group.length) return
    const reordered = [...group]
    ;[reordered[at], reordered[to]] = [reordered[to], reordered[at]]
    // Места группы среди всех братьев остаются за группой, меняется только
    // кто на них стоит.
    const siblings = units
      .filter((other) => other.parentId === unit.parentId)
      .sort(byOrder)
    const inGroup = new Set(group.map((other) => other.id))
    let next = 0
    const final = siblings.map((other) =>
      inGroup.has(other.id) ? reordered[next++] : other,
    )
    for (const [index, sibling] of final.entries()) {
      if (sibling.sortOrder !== index) {
        await update.mutateAsync({ id: sibling.id, sortOrder: index })
      }
    }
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
    // некуда влево, одинокому в столбике — никуда.
    const group = groupOf(unit)
    const at = group.findIndex((other) => other.id === unit.id)
    const column = inColumn(unit)
    if (at > 0) {
      list.push({
        id: 'move-back',
        icon: column ? ArrowUp : ArrowLeft,
        label: () => t(column ? 'orgUnits.moveUp' : 'orgUnits.moveLeft'),
        run: () => shift(unit, -1),
      })
    }
    if (at >= 0 && at < group.length - 1) {
      list.push({
        id: 'move-forward',
        icon: column ? ArrowDown : ArrowRight,
        label: () => t(column ? 'orgUnits.moveDown' : 'orgUnits.moveRight'),
        run: () => shift(unit, 1),
      })
    }
    if (!territorialHost) {
      list.push({
        id: 'delete',
        icon: Trash2,
        label: () => t('orgUnits.delete'),
        confirm: () => ({
          title: t('orgUnits.deleteTitle', { name: unit.name }),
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
        title: item.unit.name,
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
        stackLeaves
        ariaLabel={t('org.title')}
        defaultExpanded={expanded}
        sortChildren={order}
        labelOf={labelOf}
        actions={actions}
        onActivate={activate}
        emptyState={
          <p className="text-sm text-muted-foreground">{t('orgUnits.empty')}</p>
        }
        renderNode={(context) => <UnitCard context={context} />}
      />

      <OrgPeopleSheet
        view={people}
        canAssign={canAssign}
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
  return node.data.kind === 'unit' ? node.data.unit.name : node.data.name
}

/** Карточка блока: как на схеме приказа — название, имя руководителя, штат. */
function UnitCard({ context }: { context: OrgNodeContext<ChartItem> }) {
  const { t } = useTranslation()
  const { data, hasChildren, expanded, toggle } = context
  const name = data.kind === 'unit' ? data.unit.name : data.name
  const own = data.kind === 'unit' ? data.unit.ownCount : data.total
  const holder = data.kind === 'unit' ? data.unit.holderName : null
  const quota = data.kind === 'unit' ? data.unit.staffQuota : null
  const leadership = data.kind === 'unit' && data.unit.kind === 'leadership'
  const Icon = data.kind === 'region' ? MapPin : data.kind === 'pssi' ? Building2 : null

  return (
    <div
      className={cn(
        'flex w-64 items-start gap-2 rounded-lg border bg-card px-3 py-2.5 shadow-sm',
        leadership && 'border-foreground/40',
      )}
      title={
        quota === null
          ? undefined
          : t('orgUnits.quotaHint', { total: data.total, own, quota })
      }
    >
      {Icon ? (
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      ) : null}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'break-words text-sm leading-snug',
            leadership ? 'font-semibold' : 'font-medium',
          )}
        >
          {name}
        </p>
        {holder ? (
          <p className="break-words text-sm font-semibold leading-snug">
            {holder}
          </p>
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
  )
}
