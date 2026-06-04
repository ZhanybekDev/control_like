import { describe, expect, it } from 'vitest'
import ru from './locales/ru.json'
import en from './locales/en.json'

function flatKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return value && typeof value === 'object'
      ? flatKeys(value as Record<string, unknown>, path)
      : [path]
  })
}

describe('i18n locales', () => {
  it('should have identical key sets in ru and en', () => {
    const ruKeys = flatKeys(ru).sort()
    const enKeys = flatKeys(en).sort()
    expect(enKeys).toEqual(ruKeys)
  })
})
