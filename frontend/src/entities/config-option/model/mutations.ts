import { useMutation, useQueryClient } from '@tanstack/react-query'
import { configOptionsApi } from '../api/config-options-api'
import { configOptionKeys } from './queries'
import type {
  ConfigOption,
  CreateConfigOptionPayload,
  UpdateConfigOptionPayload,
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
  return useMutation<ConfigOption, Error, { id: number } & UpdateConfigOptionPayload>({
    mutationFn: ({ id, ...payload }) => configOptionsApi.update(id, payload),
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

