import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { orgApi } from '../api/org-api'
import type {
  OrgNode,
  OrgNodeMetrics,
  OrgUnplaced,
  OrgSecondment,
} from './types'

export const orgKeys = {
  all: ['org'] as const,
  tree: () => [...orgKeys.all, 'tree'] as const,
  children: (parentId: number | null) =>
    [...orgKeys.all, 'children', parentId] as const,
  metrics: (
    month: string,
    nodeIds: readonly number[],
    includeSecondments = false,
  ) =>
    [
      ...orgKeys.all,
      'metrics',
      month,
      [...nodeIds].sort((a, b) => a - b),
      includeSecondments,
    ] as const,
  secondments: (month?: string) =>
    [...orgKeys.all, 'secondments', month ?? 'today'] as const,
  unplaced: () => [...orgKeys.all, 'unplaced'] as const,
}

/**
 * Сотрудники без должности — их в дереве нет.
 *
 * `enabled` — по праву `org.manage`: маршрут закрыт им же, и спрашивать без
 * права значило бы получать 403 на каждом открытии страницы.
 */
export function useOrgUnplaced(enabled: boolean) {
  return useQuery<OrgUnplaced[]>({
    queryKey: orgKeys.unplaced(),
    queryFn: ({ signal }) => orgApi.unplaced(signal),
    enabled,
  })
}

/**
 * Всё дерево разом: онбординг и кадры показывают его целиком.
 *
 * `enabled` — для страницы, которая показывает эти виды не всегда: у КПД
 * уровни свои, ленивые, и целое дерево ему не нужно.
 */
export function useOrgTree(enabled = true) {
  return useQuery<OrgNode[]>({
    queryKey: orgKeys.tree(),
    queryFn: ({ signal }) => orgApi.tree(signal),
    enabled,
  })
}

export function useOrgSecondments(month?: string) {
  return useQuery<OrgSecondment[]>({
    queryKey: orgKeys.secondments(month),
    queryFn: ({ signal }) => orgApi.secondments(month, signal),
  })
}

/**
 * Параметры запроса детей одним местом.
 *
 * Ими пользуются двое: `useOrgChildren` (корни на старте) и ленивая подгрузка
 * в контейнере, которая зовёт `queryClient.fetchQuery` по нажатию. Две разные
 * записи ключа означали бы два кэша одного и того же уровня.
 */
export const orgChildrenQuery = (
  parentId: number | null,
): UseQueryOptions<OrgNode[]> & { queryKey: readonly unknown[] } => ({
  queryKey: orgKeys.children(parentId),
  queryFn: ({ signal }) => orgApi.children(parentId, signal),
})

export function useOrgRoots(enabled = true) {
  return useQuery<OrgNode[]>({ ...orgChildrenQuery(null), enabled })
}

/** Позиция месяца в ключе метрик — см. `orgKeys.metrics`. */
const METRICS_KEY_MONTH_INDEX = 2

/**
 * Метрики задач по узлам за месяц.
 *
 * Ключ включает отсортированный список узлов: раскрыв ветку, экран спрашивает
 * метрики уже про другой набор, и ответ на прежний вопрос ему не подходит.
 */
export function useOrgMetrics(
  nodeIds: readonly number[],
  month: string,
  enabled = true,
  includeSecondments = false,
) {
  return useQuery<OrgNodeMetrics[]>({
    queryKey: orgKeys.metrics(month, nodeIds, includeSecondments),
    queryFn: ({ signal }) =>
      orgApi.metrics(nodeIds, month, signal, includeSecondments),
    enabled: enabled && nodeIds.length > 0,
    // Метрики держатся дольше общего умолчания: раскрытие уровня меняет набор
    // узлов, и без этого каждое нажатие било бы в сервер заново.
    staleTime: 60_000,
    // Пока едет ответ про расширенный набор, прежние числа остаются на месте:
    // иначе каждое раскрытие на миг стирало бы прогресс у всего дерева, и
    // карточки сжимались бы, а потом росли обратно. Новым узлам взять пока
    // нечего — они серые до своего ответа. Только в пределах того же месяца:
    // цифры августа под заголовком «Сентябрь» были бы ложью, пусть и на
    // полсекунды.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[METRICS_KEY_MONTH_INDEX] === month
        ? previous
        : undefined,
  })
}
