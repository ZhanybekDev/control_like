import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import {
  orgChildrenQuery,
  orgKeys,
  useOrgMetrics,
  type OrgHolder,
  type OrgNode,
} from '@/entities/org'
import { formatWait, useNudge } from '@/features/notify-manager'
import { MonthPicker, currentMonthValue } from '@/shared/ui'
import {
  OrgTree,
  type OrgCardHolder,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgNodeState,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'
import { KPD_THRESHOLDS } from './thresholds'

/** Как человек назван в подтверждении и в тосте. */
function holderName(holder: OrgHolder, fallback: string): string {
  return holder.fullName ?? holder.username ?? fallback
}

/**
 * КПД: дерево должностей с долей закрытых задач и кнопкой «Оповестить».
 *
 * Уровни подгружаются по мере раскрытия, и хранилища у контейнера нет вовсе:
 * каждый раскрытый узел — это отдельный запрос TanStack Query, а список узлов
 * складывается из их результатов. Собственное состояние «накопленные узлы»
 * означало бы второй кэш поверх существующего, который пришлось бы
 * синхронизировать вручную при каждой перестановке в структуре.
 *
 * Метрики считаются по должности — задачи её поддерева, — а оповещение уходит
 * человеку: должности в Telegram не напишешь. Поэтому у должности с двумя
 * держателями два пункта «Оповестить», у вакантной — ни одного.
 */
export function KpdTree() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [month, setMonth] = useState(currentMonthValue())
  const nudge = useNudge()

  const roots = useQuery(orgChildrenQuery(null))

  /**
   * Раскрытие: сначала всё свёрнуто, открыто только то, что открыл человек.
   *
   * Раскрытие здесь управляемое, поэтому `defaultExpanded` дереву не передаётся
   * — оно бы всё равно ничего не решало. Уровни подгружаются по мере
   * раскрытия: пустое множество значит и пустой список запросов, то есть при
   * открытии страницы сервер спрашивают ровно про корни.
   */
  const [overrides, setOverrides] = useState<ReadonlyMap<number, boolean>>(
    new Map(),
  )

  const expanded = useMemo(() => {
    const open = new Set<number>()
    for (const [id, isOpen] of overrides) if (isOpen) open.add(id)
    return open
  }, [overrides])

  const expandedIds = useMemo(() => [...expanded], [expanded])

  const childQueries = useQueries({
    queries: expandedIds.map((id) => orgChildrenQuery(id)),
  })

  const nodes = useMemo(() => {
    const byId = new Map<number, OrgNode>()
    for (const node of roots.data ?? []) byId.set(node.id, node)
    for (const query of childQueries) {
      for (const node of query.data ?? []) byId.set(node.id, node)
    }
    return [...byId.values()]
  }, [roots.data, childQueries])

  const loadingIds = useMemo(
    () =>
      new Set(
        expandedIds.filter((_, index) => childQueries[index]?.isPending),
      ),
    [expandedIds, childQueries],
  )

  const errorIds = useMemo(
    () =>
      new Set(expandedIds.filter((_, index) => childQueries[index]?.isError)),
    [expandedIds, childQueries],
  )

  const nodeIds = useMemo(() => nodes.map((node) => node.id), [nodes])
  const { data: metrics } = useOrgMetrics(nodeIds, month)

  const metricsById = useMemo(() => {
    const map = new Map<number, { done: number; total: number }>()
    for (const row of metrics ?? []) map.set(row.positionId, row.subtree)
    return map
  }, [metrics])

  // Свои задачи должности — без поддерева: их показывает справка о человеке,
  // и там они означают «что на этом месте», а не «что во всей ветке».
  const ownById = useMemo(() => {
    const map = new Map<number, { done: number; total: number }>()
    for (const row of metrics ?? []) map.set(row.positionId, row.own)
    return map
  }, [metrics])

  const treeNodes = useMemo<OrgTreeNode<OrgNode>[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        parentId: node.parentId,
        data: node,
        childCount: node.childCount,
        // `null` — метрики ещё не приехали, и это не то же самое, что «ноль из
        // нуля»: узел должен остаться серым, а не позеленеть авансом.
        metrics: metricsById.get(node.id) ?? null,
      })),
    [nodes, metricsById],
  )

  const onExpandedChange = useCallback(
    (next: ReadonlySet<number>) => {
      setOverrides(() => {
        const map = new Map<number, boolean>()
        for (const node of nodes) map.set(node.id, next.has(node.id))
        return map
      })
    },
    [nodes],
  )

  // Нужен ради «Повторить»: сам первый запрос делает useQueries по раскрытию.
  const reload = useCallback(
    (id: number) =>
      queryClient.refetchQueries({ queryKey: orgKeys.children(id) }),
    [queryClient],
  )

  const actions = useCallback(
    (state: OrgNodeState<OrgNode>): OrgNodeAction<OrgNode>[] => {
      // Оповещать не о чем, когда закрыто всё: кнопка, которая ничего не
      // сообщает, только предлагает потревожить человека зря.
      const value = state.node.metrics
      if (value == null || value.total <= value.done) return []

      const holders = state.data.holders
      return holders.map((holder) => {
        const name = holderName(holder, t('org.noName'))
        // Один человек на должности — просто «Оповестить»; двое — пункты надо
        // различать по имени, иначе они выглядят как один, продублированный.
        const action =
          holders.length === 1
            ? t('notifyManager.action')
            : t('notifyManager.actionFor', { name })
        return {
          id: `nudge-${holder.id}`,
          icon: Send,
          label: () => {
            const left = nudge.secondsLeft(holder.id)
            return left > 0
              ? t('notifyManager.waitLabel', {
                  action,
                  time: formatWait(t, left),
                })
              : action
          },
          isDisabled: () => {
            if (nudge.isSending(holder.id)) return true
            const left = nudge.secondsLeft(holder.id)
            return left > 0
              ? {
                  reason: t('notifyManager.retryIn', {
                    time: formatWait(t, left),
                  }),
                }
              : false
          },
          confirm: () => ({
            title: t('notifyManager.confirmTitle'),
            description: t('notifyManager.confirmBody', { name }),
            confirmLabel: t('notifyManager.action'),
          }),
          run: () => nudge.send(holder.id, name),
        }
      })
    },
    [nudge, t],
  )

  const details = useCallback(
    (context: OrgNodeContext<OrgNode>, holder: OrgCardHolder) => {
      const own = ownById.get(context.node.id)
      return (
        <>
          {own ? (
            <>
              <dt className="text-muted-foreground">
                {t('org.positionTasks')}
              </dt>
              <dd>{t('org.ratio', { done: own.done, total: own.total })}</dd>
            </>
          ) : null}
          <ContactLines accountId={holder.id} />
        </>
      )
    },
    [ownById, t],
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <OrgTree<OrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.kpdTitle')}
        mode="readonly"
        expandedIds={expanded}
        onExpandedChange={onExpandedChange}
        onLoadChildren={reload}
        loadingIds={loadingIds}
        errorIds={errorIds}
        thresholds={KPD_THRESHOLDS}
        labelOf={(node) => node.data.title}
        cardOf={(node) => node.data}
        actions={actions}
        renderExtraDetails={details}
      />
    </div>
  )
}
