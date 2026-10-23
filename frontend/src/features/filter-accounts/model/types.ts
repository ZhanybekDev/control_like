/**
 * Значение селекта «Район», при котором подразделение не сужает список.
 *
 * Пустая строка, а не `null`: значение уходит в `SearchableSelect`, который
 * работает со строками, и в localStorage.
 */
export const ALL_SUBDIVISIONS = ''

export const ALL_REGIONS = ''

/** То же для селекта «Должность». */
export const ALL_POSITIONS = ''

/**
 * Должность «не указана» как значение пункта. Своя строка нужна потому, что
 * `null` не положить ни в значение селекта, ни в localStorage, а пустая строка
 * уже занята под «любая».
 */
export const NO_POSITION = '__none__'

export interface AccountsFilters {
  /** ID области или ALL_REGIONS. */
  region: string
  /** Название ПССИ или `ALL_SUBDIVISIONS`. */
  subdivision: string
  /** Должность, `NO_POSITION` или `ALL_POSITIONS`. */
  position: string
  /** Принимающее подразделение или ALL_SUBDIVISIONS — без ограничения. */
  secondedTo: string
}
