import { useMutation, useQueryClient } from '@tanstack/react-query'
import { orgApi } from '../api/org-api'
import { orgKeys } from './queries'
import type {
  CreateOrgUnitPayload,
  OrgUnit,
  UpdateOrgUnitPayload,
} from './types'

export function useCreateOrgUnit() {
  const qc = useQueryClient()
  return useMutation<OrgUnit[], Error, CreateOrgUnitPayload>({
    mutationFn: (payload) => orgApi.createUnit(payload),
    onSuccess: (units) => qc.setQueryData(orgKeys.units(), units),
  })
}

export function useUpdateOrgUnit() {
  const qc = useQueryClient()
  return useMutation<
    OrgUnit[],
    Error,
    { id: number } & UpdateOrgUnitPayload
  >({
    mutationFn: ({ id, ...payload }) => orgApi.updateUnit(id, payload),
    onSuccess: (units) => qc.setQueryData(orgKeys.units(), units),
  })
}

export function useDeleteOrgUnit() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => orgApi.deleteUnit(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgKeys.units() }),
  })
}

/**
 * Посадка и снятие людей: меняются числа в блоках, списки людей и список
 * кандидатов (у перенесённого — новый блок).
 */
function useMembersInvalidation(): () => Promise<void> {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: orgKeys.all })
}

export function useAddOrgUnitMembers() {
  const invalidate = useMembersInvalidation()
  return useMutation<void, Error, { unitId: number; accountIds: number[] }>({
    mutationFn: ({ unitId, accountIds }) =>
      orgApi.addMembers(unitId, accountIds),
    onSuccess: invalidate,
  })
}

export function useRemoveOrgUnitMember() {
  const invalidate = useMembersInvalidation()
  return useMutation<void, Error, { unitId: number; accountId: number }>({
    mutationFn: ({ unitId, accountId }) =>
      orgApi.removeMember(unitId, accountId),
    onSuccess: invalidate,
  })
}
