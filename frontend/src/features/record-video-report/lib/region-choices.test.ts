import { describe, expect, it } from 'vitest'
import type { ConfigOption } from '@/entities/config-option'
import { regionChoices } from './region-choices'

const subdivision = (id: number, region: { id: number; name: string } | null): ConfigOption => ({
  id,
  category: 'subdivision',
  value: `ПССИ ${id}`,
  regionId: region?.id ?? null,
  region,
})

describe('regionChoices', () => {
  // «Бишкек» справочник областей не отдаёт, но он есть у ПССИ Бишкека — и
  // судисполнитель должен его выбрать.
  it('should_add_regions_of_subdivisions_missing_from_the_region_list', () => {
    const choices = regionChoices(
      [subdivision(1, { id: 8, name: 'Бишкек' }), subdivision(2, { id: 3, name: 'Чуйская область' })],
      [
        { id: 3, name: 'Чуйская область' },
        { id: 5, name: 'Ошская область' },
      ],
      (name) => name,
    )

    expect(choices).toEqual([
      { value: 'Бишкек', label: 'Бишкек' },
      { value: 'Ошская область', label: 'Ошская область' },
      { value: 'Чуйская область', label: 'Чуйская область' },
    ])
  })

  it('should_sort_by_the_label_in_the_site_language', () => {
    const choices = regionChoices(
      [subdivision(1, null)],
      [
        { id: 1, name: 'А' },
        { id: 2, name: 'Б' },
      ],
      (name) => (name === 'А' ? 'я' : 'ю'),
    )

    expect(choices.map((choice) => choice.value)).toEqual(['Б', 'А'])
  })
})
