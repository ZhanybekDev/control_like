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
  /**
   * Как сотрудник сдаёт КПД. `'video'` — судисполнитель: текст ему закрыт,
   * день сдаётся видеоотчётами о выездах, а `report` — сводка по ним (или
   * текст, написанный до перехода на видео), только для чтения.
   */
  mode: KpdMode
}

/** Способ сдачи КПД. Решает сервер — по должности сотрудника. */
export type KpdMode = 'text' | 'video'

/** Состояние своего дня: КПД написан или нет. */
export type MyDayState = 'reported' | 'missing'

/** День месяца в списке своих дней. Зеркало серверного `MyDaySlot`. */
export interface MyDaySlot {
  date: string
  state: MyDayState
  isWeekend: boolean
}

/** Что уходит на сервер при сохранении. День не задан — сегодняшний. */
export interface SaveKpdInput {
  day?: string
  /** Документ редактора: разметку набирают только в вебе. */
  doc: string
}
