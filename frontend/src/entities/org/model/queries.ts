import { useQuery } from '@tanstack/react-query'
import { orgApi } from '../api/org-api'
import type {
  OrgCandidate,
  OrgPeopleTarget,
  OrgUnitPerson,
  OrgUnit,
  TerritorialUnit,
} from './types'

export const orgKeys = {
  all: ['org'] as const,
  units: () => [...orgKeys.all, 'units'] as const,
  territorial: () => [...orgKeys.all, 'territorial'] as const,
  people: (target: OrgPeopleTarget | null) =>
    [...orgKeys.all, 'people', target?.kind ?? 'none', target?.id ?? 0] as const,
  candidates: () => [...orgKeys.all, 'candidates'] as const,
}

export function useOrgUnits() {
  return useQuery<OrgUnit[]>({
    queryKey: orgKeys.units(),
    queryFn: ({ signal }) => orgApi.units(signal),
  })
}

export function useTerritorialUnits() {
  return useQuery<TerritorialUnit[]>({
    queryKey: orgKeys.territorial(),
    queryFn: ({ signal }) => orgApi.territorial(signal),
  })
}

/** Люди блока или ПССИ — только пока открыт их список. */
export function useOrgPeople(target: OrgPeopleTarget | null) {
  return useQuery<OrgUnitPerson[]>({
    queryKey: orgKeys.people(target),
    queryFn: ({ signal }) => orgApi.people(target!, signal),
    enabled: target !== null,
  })
}

/** Сотрудники ЦА для посадки в блок — по праву `accounts.manage`. */
export function useOrgCandidates(enabled: boolean) {
  return useQuery<OrgCandidate[]>({
    queryKey: orgKeys.candidates(),
    queryFn: ({ signal }) => orgApi.candidates(signal),
    enabled,
  })
}
