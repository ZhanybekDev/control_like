import { describe, expect, it } from 'vitest'
import { localizedName } from './localized-names'

describe('localizedName', () => {
  const sakb = { labelRu: 'ПССИ г. Нарын', labelKy: null }

  it('показывает русский перевод кыргызского значения на русском сайте', () => {
    expect(localizedName('Нарын шаардык САКБ', sakb, 'ru')).toBe('ПССИ г. Нарын')
  })

  it('оставляет исходное значение, когда перевода на язык сайта нет', () => {
    expect(localizedName('Нарын шаардык САКБ', sakb, 'ky')).toBe('Нарын шаардык САКБ')
    expect(localizedName('Директор', undefined, 'ru')).toBe('Директор')
    expect(localizedName('Бухгалтер', { labelRu: '  ' }, 'ru')).toBe('Бухгалтер')
  })

  it('показывает кыргызский перевод русского значения на кыргызском сайте', () => {
    expect(
      localizedName('Центральный аппарат', { labelKy: 'Борбордук аппарат' }, 'ky'),
    ).toBe('Борбордук аппарат')
  })
})
