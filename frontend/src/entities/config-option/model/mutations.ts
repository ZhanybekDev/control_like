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
  return useMutation<ConfigOption, Error, { id: number; value: string }>({
    mutationFn: ({ id, value }) => configOptionsApi.update(id, value),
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
