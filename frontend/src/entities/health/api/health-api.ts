import { apiGet } from '@/shared/api'

export interface HealthResponse {
  status: string
  service: string
}

export const healthApi = {
  check: (signal?: AbortSignal): Promise<HealthResponse> =>
    apiGet<HealthResponse>('/health', { signal }),
}
