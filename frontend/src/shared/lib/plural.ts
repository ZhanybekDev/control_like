// Русские формы существительного «день». Intl.PluralRules сам разбирается с
// разрядами: 1 и 21 → one, 2–4 и 22–24 → few, 5–20 и 25–30 → many.
const DAY_FORMS: Record<Intl.LDMLPluralRule, string> = {
  zero: 'дней',
  one: 'день',
  two: 'дня',
  few: 'дня',
  many: 'дней',
  other: 'дня',
}

const RU_PLURAL_RULES = new Intl.PluralRules('ru')

// Возвращает только форму слова — без числа и без предлога. Подписи вида
// «сегодня» / «завтра» / «через N дней» собирает вызывающий код.
export function pluralDays(count: number): string {
  return DAY_FORMS[RU_PLURAL_RULES.select(count)]
}
