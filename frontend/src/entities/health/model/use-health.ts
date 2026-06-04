import { useQuery } from '@tanstack/react-query'
import { healthApi, type HealthResponse } from '../api/health-api'

export const healthKeys = { status: ['health'] as const }

export function useHealth() {
  return useQuery<HealthResponse>({
    queryKey: healthKeys.status,
    queryFn: ({ signal }) => healthApi.check(signal),
    retry: 0,
  })
}
