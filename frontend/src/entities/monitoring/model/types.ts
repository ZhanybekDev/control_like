// 'reel' shows under the «Reels» tab; 'post' under «Посты».
export type MonitoredPostMediaType = 'post' | 'reel'

export interface MonitoredPostSummary {
  id: number
  shortcode: string
  postUrl: string
  mediaType: MonitoredPostMediaType
  caption: string | null
  hasThumbnail: boolean
  commentCount: number
  // Последний снимок комментариев; null — комментарии ещё не проверялись.
  commentsCheckedAt: string | null
}

// A comment left by one of our monitored accounts on the post.
export interface MonitoredPostCommentItem {
  id: number
  username: string
  fullName: string | null
  text: string
  // ISO timestamp of the comment.
  commentedAt: string
}

export interface MonitoredPostAccountItem {
  id: number
  username: string
  fullName: string | null
}

export interface MonitoredPostDetail extends MonitoredPostSummary {
  // Сколько активных аккаунтов сопоставлено со снимком комментариев.
  checked: number
  // Comments left by our active accounts, newest first.
  comments: MonitoredPostCommentItem[]
  // Активные аккаунты без комментария под постом, по логину (сортирует сервер).
  nonCommenters: MonitoredPostAccountItem[]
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

// Итог синхронизации постов аккаунта компании через официальный API.
export interface SyncResult {
  imported: number
  skipped: number
  seen: number
  // Посты, у которых комментарии не обновились: частичный успех не должен
  // выглядеть полным.
  failed: number
}
