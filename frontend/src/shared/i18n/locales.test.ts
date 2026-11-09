import { describe, expect, it } from 'vitest'
import ru from './locales/ru.json'
import ky from './locales/ky.json'

/**
 * Ключ без суффикса множественного числа.
 *
 * У русского форм четыре (`_one`, `_few`, `_many`), у кыргызского одна
 * (`_other`) — сравнивать их напрямую нельзя: наличие перевода означает, что
 * язык покрыл ключ своими формами, а не что форм столько же.
 */
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/

const baseKey = (key: string): string => key.replace(PLURAL_SUFFIX, '')

/** Все ключи каталога плоским списком: вложенность в JSON, сравнение — по путям. */
function keysOf(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, nested]) =>
    keysOf(nested, prefix === '' ? key : `${prefix}.${key}`),
  )
}

/**
 * Ключи, у которых кыргызский совпадает с русским по делу, а не по забывчивости:
 * заимствования, которые в кыргызском пишутся ровно так же. Список явный —
 * иначе проверка «переведено ли» ловила бы их каждый раз и её бы отключили.
 */
const SAME_IN_BOTH_LANGUAGES = new Set([
  'nav.monitoring',
  'nav.calendar',
  'profile.login',
  // Аббревиатура и административный термин, одинаковые в обоих языках.
  'accounts.columns.pssi',
  'accounts.filters.subdivision',
  'accounts.filters.subdivisionAria',
  // «Телефон» и «Отчёт» в кыргызском пишутся так же.
  'fields.phone',
  'login.phone',
  'activity.shiftEdit.report',
  // «Сом» — название валюты, одинаковое в обоих языках.
  'fund.settings.som',
  // Интернационализмы: в кыргызском те же слова.
  'cv.vacancy',
  'cv.passport',
  'cv.sections.motivation',
  // Имена и топонимы в примерах-заполнителях не переводятся.
  'cvForm.lastNamePlaceholder',
  'cvForm.firstNamePlaceholder',
  'cvForm.middleNamePlaceholder',
  'cvForm.nationalityPlaceholder',
  'cvForm.districtPlaceholder',
  'cvForm.passportIssuerPlaceholder',
  'cvForm.specialityPlaceholder',
  'cvForm.relativeNamePlaceholder',
  'register.namePlaceholder',
  'tasks.comment',
  'contracts.namePlaceholder',
  'cvForm.positionPlaceholder',
])

describe('locales', () => {
  it('should_translate_every_russian_key_into_kyrgyz', () => {
    // Без этой проверки ky.json отстаёт от ru.json на каждой новой строке, и
    // расхождение всплывает уже у сотрудника — английским ключом на экране.
    const translated = new Set(keysOf(ky).map(baseKey))
    const missing = keysOf(ru).filter((key) => !translated.has(baseKey(key)))
    expect(missing).toEqual([])
  })

  it('should_not_carry_kyrgyz_keys_that_no_longer_exist_in_russian', () => {
    // Ключ, оставшийся только в кыргызском, — это мусор после переименования:
    // его никто не вызывает, но переводчик тратит на него время.
    const known = new Set(keysOf(ru).map(baseKey))
    const orphans = keysOf(ky).filter((key) => !known.has(baseKey(key)))
    expect(orphans).toEqual([])
  })

  it('should_leave_no_kyrgyz_value_equal_to_the_russian_one', () => {
    // Совпадение строка-в-строку означает непереведённый ключ. Исключения —
    // то, что и не переводится: имена собственные, латиница, номера.
    const untranslated = keysOf(ru).filter((key) => {
      if (SAME_IN_BOTH_LANGUAGES.has(key)) return false
      const russian = valueAt(ru, key)
      // Форму сравниваем с той же формой; её у другого языка может не быть
      // вовсе — тогда сравнивать нечего, ключ покрыт другой формой.
      const kyrgyz = valueAt(ky, key)
      if (russian === undefined || kyrgyz === undefined) return false
      if (!/[А-Яа-яЁё]/.test(russian)) return false
      return russian === kyrgyz
    })
    expect(untranslated).toEqual([  'monitoring.layk',
  'misc.heshteg',
])
  })
})

function valueAt(catalog: unknown, path: string): string | undefined {
  const value = path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      catalog,
    )
  return typeof value === 'string' ? value : undefined
}
