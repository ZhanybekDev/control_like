/**
 * Свой КПД за день. Зеркало серверного `MyDay`
 * (backend/src/kpd/kpd-activity.service.ts).
 *
 * `report: null` — за этот день КПД не написан. Это нормальное состояние дня, а
 * не ошибка: форма показывается пустой.
 */
export interface MyDay {
  day: string
  report: string | null
  reportFormat: 'text' | 'doc'
  /** Правил администратор: сотруднику видно, что его текст переписали. */
  editedByAdmin: boolean
}

/** Что уходит на сервер при сохранении. День не задан — сегодняшний. */
export interface SaveKpdInput {
  day?: string
  /** Документ редактора: разметку набирают только в вебе. */
  doc: string
}
