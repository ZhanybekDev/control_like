// Название центрального аппарата. Зеркалит `DEFAULT_PSSI_NAME` из
// `backend/src/accounts/entities/account.entity.ts` — там это ещё и значение
// колонки по умолчанию, поэтому строки обязаны совпадать буквально.
export const CENTRAL_OFFICE_PSSI_NAME = 'Центральный аппарат'

const KYRGYZ_TO_RUSSIAN_LETTER: Readonly<Record<string, string>> = {
  Ү: 'У',
  ү: 'у',
  Ө: 'О',
  ө: 'о',
  Ң: 'Н',
  ң: 'н',
}

/** Показывает название ПССИ только буквами русского алфавита. */
export function pssiDisplayName(value: string): string {
  return value.replace(
    /[ҮүӨөҢң]/g,
    (letter) => KYRGYZ_TO_RUSSIAN_LETTER[letter],
  )
}
