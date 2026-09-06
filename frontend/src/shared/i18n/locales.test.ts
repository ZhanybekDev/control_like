import { describe, expect, it } from 'vitest'
import ru from './locales/ru.json'
import ky from './locales/ky.json'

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
])

describe('locales', () => {
  it('should_translate_every_russian_key_into_kyrgyz', () => {
    // Без этой проверки ky.json отстаёт от ru.json на каждой новой строке, и
    // расхождение всплывает уже у сотрудника — английским ключом на экране.
    const missing = keysOf(ru).filter((key) => !keysOf(ky).includes(key))
    expect(missing).toEqual([])
  })

  it('should_not_carry_kyrgyz_keys_that_no_longer_exist_in_russian', () => {
    // Ключ, оставшийся только в кыргызском, — это мусор после переименования:
    // его никто не вызывает, но переводчик тратит на него время.
    const orphans = keysOf(ky).filter((key) => !keysOf(ru).includes(key))
    expect(orphans).toEqual([])
  })

  it('should_leave_no_kyrgyz_value_equal_to_the_russian_one', () => {
    // Совпадение строка-в-строку означает непереведённый ключ. Исключения —
    // то, что и не переводится: имена собственные, латиница, номера.
    const untranslated = keysOf(ru).filter((key) => {
      if (SAME_IN_BOTH_LANGUAGES.has(key)) return false
      const russian = valueAt(ru, key)
      const kyrgyz = valueAt(ky, key)
      if (russian === undefined || kyrgyz === undefined) return false
      if (!/[А-Яа-яЁё]/.test(russian)) return false
      return russian === kyrgyz
    })
    expect(untranslated).toEqual([])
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
