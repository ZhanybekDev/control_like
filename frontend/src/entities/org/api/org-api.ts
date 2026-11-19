import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type {
  CreateOrgUnitPayload,
  OrgCandidate,
  OrgPeopleTarget,
  OrgPersonCard,
  OrgUnit,
  OrgUnitPerson,
  TerritorialUnit,
  UpdateOrgUnitPayload,
} from '../model/types'

export const orgApi = {
  units: (signal?: AbortSignal): Promise<OrgUnit[]> =>
    apiGet<OrgUnit[]>('/org/units', { signal }),
  territorial: (signal?: AbortSignal): Promise<TerritorialUnit[]> =>
    apiGet<TerritorialUnit[]>('/org/territorial', { signal }),
  people: (
    target: OrgPeopleTarget,
    signal?: AbortSignal,
  ): Promise<OrgUnitPerson[]> =>
    apiGet<OrgUnitPerson[]>(
      target.kind === 'unit'
        ? `/org/units/${target.id}/people`
        : `/org/subdivisions/${target.id}/people`,
      { signal },
    ),
  person: (accountId: number, signal?: AbortSignal): Promise<OrgPersonCard> =>
    apiGet<OrgPersonCard>(`/org/people/${accountId}`, { signal }),
  candidates: (signal?: AbortSignal): Promise<OrgCandidate[]> =>
    apiGet<OrgCandidate[]>('/org/candidates', { signal }),
  /** Ответ правок блоков — все блоки заново: меняются и соседи. */
  createUnit: (payload: CreateOrgUnitPayload): Promise<OrgUnit[]> =>
    apiPost<OrgUnit[]>('/org/units', payload),
  updateUnit: (id: number, payload: UpdateOrgUnitPayload): Promise<OrgUnit[]> =>
    apiPatch<OrgUnit[]>(`/org/units/${id}`, payload),
  deleteUnit: (id: number): Promise<void> => apiDelete(`/org/units/${id}`),
  addMembers: (id: number, accountIds: number[]): Promise<void> =>
    apiPost<void>(`/org/units/${id}/members`, { accountIds }),
  removeMember: (id: number, accountId: number): Promise<void> =>
    apiDelete(`/org/units/${id}/members/${accountId}`),
}
