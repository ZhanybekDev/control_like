import { useMutation } from '@tanstack/react-query'
import {
  resetAccountPassword,
  type ResetAccountPasswordPayload,
} from '../api/reset-account-password'

export function useResetAccountPassword() {
  return useMutation<void, Error, ResetAccountPasswordPayload>({
    mutationFn: resetAccountPassword,
  })
}
