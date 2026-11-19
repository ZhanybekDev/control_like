import { useQuery } from '@tanstack/react-query'
import { orgApi } from '../api/org-api'
import type {
  OrgCandidate,
  OrgPeopleTarget,
  OrgPersonCard,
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
  person: (accountId: number | null) =>
    [...orgKeys.all, 'person', accountId ?? 0] as const,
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

/**
 * Карточка человека — только пока она открыта (`enabled`).
 *
 * `staleTime: 0`: правки схемы блоков обновляют лишь `orgKeys.units()`, и без
 * этого повторно открытая карточка до 30 секунд общего срока показывала бы
 * блок, из которого человека уже вывели, или старое название блока. Каждое
 * новое открытие включает запрос заново и потому перечитывает карточку.
 */
export function useOrgPersonCard(accountId: number | null, enabled: boolean) {
  return useQuery<OrgPersonCard>({
    queryKey: orgKeys.person(accountId),
    queryFn: ({ signal }) => orgApi.person(accountId!, signal),
    enabled: enabled && accountId !== null,
    staleTime: 0,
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
