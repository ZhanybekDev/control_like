import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { cabinetApi } from '../api/cabinet-api'
import type { Cabinet, CabinetPayload } from './types'

export const cabinetKeys = {
  all: ['cabinets'] as const,
}

export function useCabinetAudit(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...cabinetKeys.all, 'audit'],
    queryFn: ({ pageParam, signal }) => cabinetApi.audit(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.length === 50 ? page.at(-1)?.id : undefined),
    enabled,
  })
}

export function useCabinets() {
  return useQuery<Cabinet[]>({
    queryKey: cabinetKeys.all,
    queryFn: ({ signal }) => cabinetApi.list(signal),
  })
}

// Переименование кабинета меняет подписи тредов, удаление — сам список, поэтому
// после любой правки перечитывается справочник целиком: он маленький.
export function useCreateCabinet() {
  const qc = useQueryClient()
  return useMutation<Cabinet, Error, CabinetPayload>({
    mutationFn: (payload) => cabinetApi.create(payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: cabinetKeys.all }),
  })
}

export function useUpdateCabinet() {
  const qc = useQueryClient()
  return useMutation<Cabinet, Error, { id: number; payload: Partial<CabinetPayload> }>({
    mutationFn: ({ id, payload }) => cabinetApi.update(id, payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: cabinetKeys.all }),
  })
}

export function useDeleteCabinet() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => cabinetApi.remove(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: cabinetKeys.all }),
  })
}
