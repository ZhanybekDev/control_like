import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import {
  orgChildrenQuery,
  orgKeys,
  useOrgMetrics,
  type OrgNode,
} from '@/entities/org'
import { formatWait, useNudge } from '@/features/notify-manager'
import { MonthPicker, currentMonthValue } from '@/shared/ui'
import {
  OrgTree,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'
import { MONITOR_THRESHOLDS } from './thresholds'

/**
 * Мониторинг задач: дерево с метриками и кнопкой «Оповестить».
 *
 * Уровни подгружаются по мере раскрытия, и хранилища у контейнера нет вовсе:
 * каждый раскрытый узел — это отдельный запрос TanStack Query, а список узлов
 * складывается из их результатов. Собственное состояние «накопленные узлы»
 * означало бы второй кэш поверх существующего, который пришлось бы
 * синхронизировать вручную при каждой смене руководителя.
 */
export function MonitorTree() {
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
    for (const row of metrics ?? []) map.set(row.accountId, row.subtree)
    return map
  }, [metrics])

  const treeNodes = useMemo<OrgTreeNode<OrgNode>[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        parentId: node.managerId,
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

  const actions = useMemo<OrgNodeAction<OrgNode>[]>(
    () => [
      {
        id: 'nudge',
        icon: Send,
        label: (state) => {
          const left = nudge.secondsLeft(state.node.id)
          return left > 0
            ? t('notifyManager.waitLabel', { time: formatWait(t, left) })
            : t('notifyManager.action')
        },
        // Оповещать не о чем, когда закрыто всё: кнопка, которая ничего не
        // сообщает, только предлагает потревожить человека зря.
        isVisible: (state) => {
          const value = state.node.metrics
          return value != null && value.total > value.done
        },
        isDisabled: (state) => {
          if (nudge.isSending(state.node.id)) return true
          const left = nudge.secondsLeft(state.node.id)
          return left > 0
            ? { reason: t('notifyManager.retryIn', { time: formatWait(t, left) }) }
            : false
        },
        confirm: (state) => ({
          title: t('notifyManager.confirmTitle'),
          description: t('notifyManager.confirmBody', {
            name: state.data.fullName ?? state.data.username ?? '',
          }),
          confirmLabel: t('notifyManager.action'),
        }),
        run: (state) =>
          nudge.send(
            state.node.id,
            state.data.fullName ?? state.data.username ?? '',
          ),
      },
    ],
    [nudge, t],
  )

  const contacts = useCallback(
    (context: OrgNodeContext<OrgNode>) => (
      <ContactLines accountId={context.node.id} />
    ),
    [],
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <OrgTree<OrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.monitorTitle')}
        mode="readonly"
        expandedIds={expanded}
        onExpandedChange={onExpandedChange}
        onLoadChildren={reload}
        loadingIds={loadingIds}
        errorIds={errorIds}
        thresholds={MONITOR_THRESHOLDS}
        labelOf={(node) => node.data.fullName}
        cardOf={(node) => node.data}
        actions={actions}
        renderExtraDetails={contacts}
      />
    </div>
  )
}
