import { apiPost } from '@/shared/api'
import type { LikeCheckResult } from '../model/types'

export const likesApi = {
  check: (postUrl: string): Promise<LikeCheckResult> =>
    apiPost<LikeCheckResult>('/likes/check', { postUrl }),
}
