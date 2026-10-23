import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type {
  CreatePositionPayload,
  NudgeResult,
  OrgNode,
  OrgNodeMetrics,
  OrgSecondment,
  OrgUnplaced,
} from '../model/types'

export const orgApi = {
  /** Всё дерево разом — для онбординга: должностей десятки. */
  tree: (signal?: AbortSignal): Promise<OrgNode[]> =>
    apiGet<OrgNode[]>('/org/tree', { signal }),
  /** Подчинённые должности узла; `null` — корни дерева. */
  children: (
    parentId: number | null,
    signal?: AbortSignal,
  ): Promise<OrgNode[]> =>
    apiGet<OrgNode[]>(
      parentId === null
        ? '/org/children'
        : `/org/children?parentId=${parentId}`,
      { signal },
    ),
  secondments: (
    month?: string,
    signal?: AbortSignal,
  ): Promise<OrgSecondment[]> =>
    apiGet<OrgSecondment[]>(
      `/org/secondments${month === undefined ? '' : `?month=${month}`}`,
      { signal },
    ),
  metrics: (
    nodeIds: readonly number[],
    month: string,
    signal?: AbortSignal,
    includeSecondments = false,
  ): Promise<OrgNodeMetrics[]> =>
    apiGet<OrgNodeMetrics[]>(
      `/org/metrics?nodeIds=${nodeIds.join(',')}&month=${month}${includeSecondments ? '&includeSecondments=true' : ''}`,
      { signal },
    ),
  /** Сотрудники без должности — кадровику, чтобы дерево не казалось полным. */
  unplaced: (signal?: AbortSignal): Promise<OrgUnplaced[]> =>
    apiGet<OrgUnplaced[]>('/org/unplaced', { signal }),
  createPosition: (payload: CreatePositionPayload): Promise<OrgNode> =>
    apiPost<OrgNode>('/org/positions', payload),
  setParent: (id: number, parentId: number | null): Promise<OrgNode> =>
    apiPatch<OrgNode>(`/org/positions/${id}/parent`, { parentId }),
  deletePosition: (id: number): Promise<void> =>
    apiDelete(`/org/positions/${id}`),
  // Текст сообщения собирает сервер: клиент не должен уметь написать сотруднику
  // что угодно от чужого имени. Адресат — человек на должности, не должность.
  nudge: (accountId: number): Promise<NudgeResult> =>
    apiPost<NudgeResult>(`/org/holders/${accountId}/nudge`, {}),
}
