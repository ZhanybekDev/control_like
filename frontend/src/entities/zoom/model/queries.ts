import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zoomApi } from '../api/zoom-api'
import type { ZoomCredentialsPayload, ZoomStatus } from './types'

export const zoomKeys = {
  status: ['zoom', 'status'] as const,
}

export function useZoomStatus(enabled = true) {
  return useQuery<ZoomStatus>({
    queryKey: zoomKeys.status,
    queryFn: ({ signal }) => zoomApi.status(signal),
    enabled,
  })
}

export function useSaveZoomCredentials() {
  const qc = useQueryClient()
  return useMutation<ZoomStatus, Error, ZoomCredentialsPayload>({
    mutationFn: (payload) => zoomApi.save(payload),
    onSuccess: (status) => qc.setQueryData(zoomKeys.status, status),
  })
}
