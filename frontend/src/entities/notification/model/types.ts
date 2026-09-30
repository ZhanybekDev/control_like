export type NotificationKind = 'chat_message' | 'task_assigned' | 'task_status'

export interface AppNotification {
  id: number
  kind: NotificationKind
  title: string
  body: string
  /** Путь внутри сайта: `/chats/3`, `/tasks/12`. */
  link: string
  /** Сколько событий склеено в строку (сообщения одного треда). */
  count: number
  readAt: string | null
  createdAt: string
  updatedAt: string
}

export interface NotificationPage {
  items: AppNotification[]
  hasMore: boolean
  unreadCount: number
}

export interface NotificationNewEvent {
  notification: AppNotification
  unreadCount: number
}

export interface NotificationReadEvent {
  ids: number[]
  unreadCount: number
}
