// 'unknown' only occurs on a partial fetch: the account isn't among the ~100
// returned likers, but a like beyond that window can't be ruled out.
export type LikeStatus = 'liked' | 'not_liked' | 'unknown'

export interface MonitoredPostResultItem {
  id: number
  username: string
  fullName: string | null
  status: LikeStatus
}

// 'reel' shows under the «Reels» tab; 'post' under «Посты».
export type MonitoredPostMediaType = 'post' | 'reel'

export interface MonitoredPostSummary {
  id: number
  shortcode: string
  postUrl: string
  mediaType: MonitoredPostMediaType
  caption: string | null
  hasThumbnail: boolean
  totalLikes: number
  commentCount: number
  likersFetched: number
  lastCheckedAt: string | null
  // Active accounts checked. On a partial fetch, accounts not found are
  // "unknown" (may have liked beyond the ~100 window), not confirmed non-likers.
  checked: number
  notLikedCount: number
  unknownCount: number
  // Instagram truncated the likers list (~100): absence means "unknown", not
  // "did not like".
  partial: boolean
}

// A comment left by one of our monitored accounts on the post.
export interface MonitoredPostCommentItem {
  id: number
  username: string
  fullName: string | null
  text: string
  // ISO timestamp of the comment (Instagram created_at).
  commentedAt: string
}

export interface MonitoredPostDetail extends MonitoredPostSummary {
  likedCount: number
  // Non-likers first, then likers (sorted server-side).
  results: MonitoredPostResultItem[]
  // Comments left by our active accounts, newest first.
  comments: MonitoredPostCommentItem[]
}

export interface MonitoredPostHistoryItem {
  id: number
  totalLikes: number
  commentCount: number
  // Change in totalLikes vs the previous point; null for the first one.
  delta: number | null
  capturedAt: string
}

export interface RemindResult {
  // How many recipients were queued for WhatsApp delivery (after the anti-ban cap).
  recipients: number
}

// Outcome of importing the org account's latest posts/reels into monitoring.
export interface SyncResult {
  imported: number
  skipped: number
  seen: number
}
