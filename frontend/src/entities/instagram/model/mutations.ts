import { useMutation, useQueryClient } from '@tanstack/react-query'
import { instagramApi } from '../api/instagram-api'
import { instagramKeys } from './queries'
import type {
  InstagramCookies,
  InstagramCredentialsStatus,
  InstagramGraphStatus,
  InstagramStatus,
  UpdateInstagramCredentials,
} from './types'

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

export function useUpdateInstagramCredentials() {
  const qc = useQueryClient()
  return useMutation<
    InstagramCredentialsStatus,
    Error,
    UpdateInstagramCredentials
  >({
    mutationFn: (payload) => instagramApi.updateCredentials(payload),
    onSuccess: (status) => {
      // The PATCH answers with the fresh status, so seed it rather than refetch.
      qc.setQueryData(instagramKeys.credentials(), status)
    },
  })
}

export function useUpdateInstagramGraphToken() {
  const qc = useQueryClient()
  return useMutation<InstagramGraphStatus, Error, string>({
    mutationFn: (token) => instagramApi.updateGraphToken(token),
    onSuccess: (status) => {
      // Ответ PUT — уже свежий статус, перезапрашивать незачем. Профиль в шапке
      // мог смениться вместе с токеном (другой аккаунт или первое подключение).
      qc.setQueryData(instagramKeys.graphStatus(), status)
      void qc.invalidateQueries({ queryKey: instagramKeys.profile() })
    },
  })
}
