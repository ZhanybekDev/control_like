import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import {
  orgChildrenQuery,
  orgKeys,
  useOrgMetrics,
  useOrgSecondments,
  projectSecondments,
  type ProjectedOrgNode,
  type OrgHolder,
  type OrgNode,
} from '@/entities/org'
import { formatWait, useNudge } from '@/features/notify-manager'
import {
  OrgTree,
  type OrgCardData,
  type OrgCardHolder,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgNodeState,
  type OrgTreeNode,
  type TaskCount,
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
 * Метрики считаются по должности — задачи её поддерева, — и отдельно по
 * тому, кто на ней стоит. Оповещение уходит человеку: должности в Telegram
 * не напишешь, а вакантной — некому, и пункта у неё нет.
 *
 * Месяц приходит от страницы: его выбирают в заголовке, рядом с выбором
 * вида, а не над деревом — это настройка страницы, а не дерева.
 */
export function KpdTree({ month }: { month: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const nudge = useNudge()

  const secondments = useOrgSecondments(month)
  const roots = useQuery(orgChildrenQuery(null))

  /**
   * Раскрытие: сначала всё свёрнуто, открыто только то, что открыл человек.
   *
   * Раскрытие здесь управляемое, поэтому `defaultExpanded` дереву не передаётся
   * — оно бы всё равно ничего не решало. Уровни подгружаются по мере
   * раскрытия: пустое множество значит и пустой список запросов, то есть при
   * открытии страницы сервер спрашивают ровно про корни. Свёрнутая ветка
   * раскрытия внуков не теряет: раскрыл директора обратно — и всё, что было
   * открыто под ним, открыто по-прежнему, как в остальных видах.
   */
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())

  const expandedIds = useMemo(
    () => [...expanded].filter((id) => id > 0),
    [expanded],
  )

  const childQueries = useQueries({
    queries: expandedIds.map((id) => orgChildrenQuery(id)),
  })

  // Узлы — только достижимые от корней через раскрытые. Свёрнутый директор
  // уносит с собой всю ветку, хотя его внуки по-прежнему числятся раскрытыми
  // и их запросы живы: положи их в список без родителей — дерево сочло бы
  // их корнями и выстроило в один плоский столбец.
  const physicalNodes = useMemo(() => {
    const loaded = new Map<number, readonly OrgNode[]>()
    expandedIds.forEach((id, index) => {
      const children = childQueries[index]?.data
      if (children !== undefined) loaded.set(id, children)
    })
    const reachable: OrgNode[] = []
    // Посещённые — по той же причине, что `breakCycles` в `build-tree.ts`:
    // кольцо, заведённое мимо приложения, иначе гоняло бы очередь вечно, и
    // защита дерева не успела бы сработать — она дальше по конвейеру.
    const seen = new Set<number>()
    const queue = [...(roots.data ?? [])]
    for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
      if (seen.has(node.id)) continue
      seen.add(node.id)
      reachable.push(node)
      queue.push(...(loaded.get(node.id) ?? []))
    }
    return reachable
  }, [roots.data, expandedIds, childQueries])

  const nodes = useMemo(
    () =>
      projectSecondments(
        physicalNodes,
        secondments.data ?? [],
        {
          group: t('org.secondmentGroup'),
          unplaced: t('org.noPosition'),
        },
        expanded,
      ),
    [physicalNodes, secondments.data, expanded, t],
  )

  const loadingIds = useMemo(
    () =>
      new Set(expandedIds.filter((_, index) => childQueries[index]?.isPending)),
    [expandedIds, childQueries],
  )

  const errorIds = useMemo(
    () =>
      new Set(expandedIds.filter((_, index) => childQueries[index]?.isError)),
    [expandedIds, childQueries],
  )

  const nodeIds = useMemo(
    () => physicalNodes.map((node) => node.id),
    [physicalNodes],
  )
  const metricsQuery = useOrgMetrics(nodeIds, month, true, true)
  const metrics = metricsQuery.data

  const metricsById = useMemo(() => {
    const map = new Map<number, TaskCount>()
    for (const row of metrics ?? []) map.set(row.positionId, row.subtree)
    return map
  }, [metrics])

  // Свои задачи человека на должности — справке о нём.
  const ownById = useMemo(() => {
    const map = new Map<number, TaskCount>()
    for (const row of metrics ?? []) map.set(row.positionId, row.own)
    return map
  }, [metrics])

  const treeNodes = useMemo<OrgTreeNode<ProjectedOrgNode>[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        parentId: node.parentId,
        data: node,
        childCount: node.childCount,
        // `null` — метрики ещё не приехали, и это не то же самое, что «ноль из
        // нуля»: узел должен остаться серым, а не позеленеть авансом.
        metrics:
          node.projection === 'secondment'
            ? node.metrics
            : (metricsById.get(node.id) ?? null),
      })),
    [nodes, metricsById],
  )

  // Карточки с цифрами людей — считаются вместе с узлами, а не в `cardOf` на
  // каждый рендер: карточка держит фото, и новая ссылка на держателя
  // перезапрашивала бы его.
  const cards = useMemo(() => {
    const map = new Map<number, OrgCardData>()
    for (const node of nodes) {
      map.set(node.id, {
        ...node,
        holder:
          node.holder === null
            ? null
            : {
                ...node.holder,
                // `null` — цифры ещё не приехали: строки в справке пока нет.
                metrics:
                  node.projection === 'secondment'
                    ? node.metrics
                    : (ownById.get(node.id) ?? null),
              },
      })
    }
    return map
  }, [nodes, ownById])

  // Нужен ради «Повторить»: сам первый запрос делает useQueries по раскрытию.
  const reload = useCallback(
    async (id: number) => {
      if (id > 0)
        await queryClient.refetchQueries({ queryKey: orgKeys.children(id) })
    },
    [queryClient],
  )

  const actions = useCallback(
    (
      state: OrgNodeState<ProjectedOrgNode>,
    ): OrgNodeAction<ProjectedOrgNode>[] => {
      // Оповещать некого на вакантной должности и не о чем, когда закрыто всё:
      // кнопка, которая ничего не сообщает, только предлагает потревожить
      // человека зря.
      const holder = state.data.holder
      const value = state.node.metrics
      if (
        state.data.projection !== undefined ||
        holder === null ||
        value == null ||
        value.total <= value.done
      ) {
        return []
      }

      const name = holderName(holder, t('org.noName'))
      return [
        {
          id: 'nudge',
          icon: Send,
          label: () => {
            const left = nudge.secondsLeft(holder.id)
            return left > 0
              ? t('notifyManager.waitLabel', { time: formatWait(t, left) })
              : t('notifyManager.action')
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
        },
      ]
    },
    [nudge, t],
  )

  const contacts = useCallback(
    (_context: OrgNodeContext<ProjectedOrgNode>, holder: OrgCardHolder) => (
      <ContactLines accountId={holder.id} />
    ),
    [],
  )

  return (
    <>
      {roots.error || secondments.error || metricsQuery.error ? (
        <p role="alert" className="text-sm text-destructive">
          {(roots.error ?? secondments.error ?? metricsQuery.error)?.message}
        </p>
      ) : null}
      <OrgTree<ProjectedOrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.kpdTitle')}
        mode="readonly"
        expandedIds={expanded}
        onExpandedChange={setExpanded}
        onLoadChildren={reload}
        loadingIds={loadingIds}
        errorIds={errorIds}
        thresholds={KPD_THRESHOLDS}
        labelOf={(node) => node.data.title}
        cardOf={(node) => cards.get(node.id) ?? node.data}
        actions={actions}
        renderExtraDetails={contacts}
      />
    </>
  )
}
