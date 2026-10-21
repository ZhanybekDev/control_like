import { useMutation } from '@tanstack/react-query'
import { apiPost } from '@/shared/api'

export function useViewPassword(kind: 'account' | 'submission', id: number) {
  return useMutation({
    mutationKey: ['view-password', kind, id],
    gcTime: 0,
    mutationFn: () => apiPost<{ password: string | null }>(
      kind === 'account' ? `/users/account/${id}/password` : `/submissions/${id}/password`,
      {},
    ),
  })
}
