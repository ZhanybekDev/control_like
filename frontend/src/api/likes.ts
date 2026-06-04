import { apiPost } from './http'

export interface LikeCheckResultItem {
  id: number
  username: string
  fullName: string | null
  liked: boolean
}

export interface LikeCheckResult {
  postUrl: string
  shortcode: string
  mediaId: string
  totalLikes: number
  likersFetched: number
  checked: number
  likedCount: number
  results: LikeCheckResultItem[]
}

export const likesApi = {
  check: (postUrl: string): Promise<LikeCheckResult> =>
    apiPost<LikeCheckResult>('/likes/check', { postUrl }),
}
