import { useQuery } from '@tanstack/react-query'
import { configOptionsApi } from '../api/config-options-api'

export const configOptionKeys = {
  all: ['config-options'] as const,
  regions: ['subdivision-regions'] as const,
}

export function useConfigOptions() {
  return useQuery({
    queryKey: configOptionKeys.all,
    queryFn: ({ signal }) => configOptionsApi.list(signal),
  })
}

export function useSubdivisionHierarchy(enabled = true) {
  return useQuery({
    queryKey: configOptionKeys.all,
    queryFn: ({ signal }) => configOptionsApi.list(signal),
    enabled,
    select: (rows) => rows.filter((row) => row.category === 'subdivision'),
  })
}

export function useSubdivisionRegions() {
  return useQuery({ queryKey: configOptionKeys.regions, queryFn: ({ signal }) => configOptionsApi.regions(signal) })
}

export function useSubdivisionDetails() {
  return useQuery({
    queryKey: [...configOptionKeys.all, 'details'],
    queryFn: ({ signal }) => configOptionsApi.details(signal),
    select: (rows) => rows.filter((row) => row.category === 'subdivision'),
  })
}
