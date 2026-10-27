import { apiPatch } from '@/shared/api'

export interface ResetAccountPasswordPayload {
  accountId: number
  newPassword: string
}

export function resetAccountPassword({
  accountId,
  newPassword,
}: ResetAccountPasswordPayload): Promise<void> {
  return apiPatch<void>(`/users/account/${accountId}/password`, { newPassword })
}
