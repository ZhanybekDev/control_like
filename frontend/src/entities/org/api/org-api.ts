import { apiGet, apiPatch, apiPost } from '@/shared/api'
import type { NudgeResult, OrgNode, OrgNodeMetrics } from '../model/types'

export const orgApi = {
  /** Всё дерево разом — для онбординга: людей десятки. */
  tree: (signal?: AbortSignal): Promise<OrgNode[]> =>
    apiGet<OrgNode[]>('/org/tree', { signal }),
  /** Прямые подчинённые узла; `null` — корни дерева. */
  children: (parentId: number | null, signal?: AbortSignal): Promise<OrgNode[]> =>
    apiGet<OrgNode[]>(
      parentId === null ? '/org/children' : `/org/children?parentId=${parentId}`,
      { signal },
    ),
  metrics: (
    nodeIds: readonly number[],
    month: string,
    signal?: AbortSignal,
  ): Promise<OrgNodeMetrics[]> =>
    apiGet<OrgNodeMetrics[]>(
      `/org/metrics?nodeIds=${nodeIds.join(',')}&month=${month}`,
      { signal },
    ),
  setManager: (id: number, managerId: number | null): Promise<OrgNode> =>
    apiPatch<OrgNode>(`/org/${id}/manager`, { managerId }),
  // Текст сообщения собирает сервер: клиент не должен уметь написать сотруднику
  // что угодно от чужого имени.
  nudge: (id: number): Promise<NudgeResult> =>
    apiPost<NudgeResult>(`/org/${id}/nudge`, {}),
}
