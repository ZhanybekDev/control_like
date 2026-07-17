import { useMutation, useQueryClient } from '@tanstack/react-query'
import { instagramApi } from '../api/instagram-api'
import { instagramKeys } from './queries'
import type { InstagramCookies, InstagramStatus } from './types'

export function useUpdateInstagramCookies() {
  const qc = useQueryClient()
  return useMutation<InstagramStatus, Error, InstagramCookies>({
    mutationFn: (payload) => instagramApi.updateCookies(payload),
    onSuccess: (status) => {
      // The PATCH response already carries a fresh status — seed it so the
      // indicator updates immediately, then drop the cached secret values.
      qc.setQueryData(instagramKeys.status(), status)
      void qc.invalidateQueries({ queryKey: instagramKeys.cookies() })
    },
  })
}
