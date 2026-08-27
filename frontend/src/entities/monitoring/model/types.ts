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
  // Сколько сообщений реально ушло (после анти-бан ограничения).
  recipients: number
  // Сколько не доставлено: 429 от Telegram уходит сюда, а не в исключение.
  failed: number
}

// Исход напоминания тем, кто не оставил комментарий. Причины «никому не ушло»
// разобраны по вариантам: «все прокомментировали» и «нет данных о комментариях»
// — разные новости, и одинаковый ноль получателей склеил бы их в одно.
// `unreachable` — не оставившие комментарий, у которых нет чата с ботом.
// `never-checked`, а не «пустой снимок»: снимок хранит комментарии только наших
// активных аккаунтов, поэтому у проверенного поста, под которым не написал никто
// из сотрудников, он тоже пуст — а это повод напомнить всем, а не отказ.
export type RemindCommentsOutcome =
  | { status: 'sent'; recipients: number; failed: number; unreachable: number }
  | { status: 'never-checked' }
  | { status: 'everyone-commented' }
  | { status: 'nobody-reachable'; nonCommenters: number }
  | { status: 'nobody-subscribed'; nonCommenters: number }

// Outcome of importing the org account's latest posts/reels into monitoring.
export interface SyncResult {
  imported: number
  skipped: number
  seen: number
}
