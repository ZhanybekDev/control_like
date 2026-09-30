/**
 * События домена, которыми модули сообщают друг другу о переменах, не
 * импортируя друг друга.
 *
 * Модуль-источник не знает, кто его слушает: карточка сотрудника не обязана
 * знать про сокеты чата, а задачи — про треды, куда их отправляли. Прямой
 * импорт замкнул бы круг (чат создаёт задачи, задачи двигают чат).
 */

/** Справочник кабинетов изменился — списки тредов у всех надо перечитать. */
export const CABINETS_CHANGED = 'cabinets.changed';

/**
 * У логина мог смениться доступ к чату: пересадили, удалили карточку,
 * перенесли логин на новый ключ. Слушатель перечитывает человека из базы.
 */
export const CHAT_MEMBER_CHANGED = 'chat.member_changed';

export interface ChatMemberChangedEvent {
  /** Ключи логинов, чей доступ надо перепроверить (старый и новый при переносе). */
  loginUsernames: string[];
}

/** Статус задачи сменился — карточки в тредах и уведомления. */
export const TASK_STATUS_CHANGED = 'task.status_changed';

export interface TaskStatusChangedEvent {
  taskId: number;
  actorId: number;
  previousStatus: string;
  status: string;
}

/** Название, описание или срок задачи изменились — карточки перерисовать. */
export const TASK_UPDATED = 'task.updated';

/** Задача удалена — карточки в тредах показывают «задача удалена». */
export const TASK_REMOVED = 'task.removed';

export interface TaskChangedEvent {
  taskId: number;
}
