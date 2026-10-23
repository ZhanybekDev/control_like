import { useMutation, useQueryClient } from '@tanstack/react-query'
import { configOptionsApi } from '../api/config-options-api'
import { configOptionKeys } from './queries'
import type {
  ConfigOption,
  CreateConfigOptionPayload,
} from './types'

export function useCreateConfigOption() {
  const qc = useQueryClient()
  return useMutation<ConfigOption, Error, CreateConfigOptionPayload>({
    mutationFn: (payload) => configOptionsApi.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: configOptionKeys.all }),
  })
}

export function useUpdateConfigOption() {
  const qc = useQueryClient()
  return useMutation<ConfigOption, Error, { id: number; value: string; regionId?: number | null }>({
    mutationFn: ({ id, value, regionId }) => configOptionsApi.update(id, value, regionId),
    // Both list and graph read this same configuration query.
    onSuccess: () => qc.invalidateQueries({ queryKey: configOptionKeys.all }),
  })
}

export function useDeleteConfigOption() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => configOptionsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: configOptionKeys.all }),
  })
}

function useRegionMutation<T>(mutationFn: (payload: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn, onSuccess: async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: configOptionKeys.regions }),
      qc.invalidateQueries({ queryKey: configOptionKeys.all }),
    ])
  } })
}

export function useCreateSubdivisionRegion() {
  return useRegionMutation((name: string) => configOptionsApi.createRegion(name))
}
export function useUpdateSubdivisionRegion() {
  return useRegionMutation(({ id, name }: { id: number; name: string }) => configOptionsApi.updateRegion(id, name))
}
export function useDeleteSubdivisionRegion() {
  return useRegionMutation((id: number) => configOptionsApi.removeRegion(id))
}
