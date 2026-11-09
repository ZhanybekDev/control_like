import { useQuery } from '@tanstack/react-query'
import { monitoringApi } from '../api/monitoring-api'
import type { MonitoredPostDetail, MonitoredPostSummary } from './types'

export const monitoringKeys = {
  all: ['monitoring'] as const,
  list: () => [...monitoringKeys.all, 'list'] as const,
  detail: (id: number) => [...monitoringKeys.all, 'detail', id] as const,
}

export function useMonitoredPosts() {
  return useQuery<MonitoredPostSummary[]>({
    queryKey: monitoringKeys.list(),
    queryFn: ({ signal }) => monitoringApi.list(signal),
  })
}

export function useMonitoredPost(id: number) {
  return useQuery<MonitoredPostDetail>({
    queryKey: monitoringKeys.detail(id),
    queryFn: ({ signal }) => monitoringApi.get(id, signal),
  })
}
