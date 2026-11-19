import { describe, expect, it } from 'vitest'
import { countByRegion } from './region-counts'

describe('countByRegion', () => {
  it('should_count_every_visit_by_its_region_field', () => {
    const counts = countByRegion([
      { region: 'Бишкек' },
      { region: 'Чуйская область' },
      { region: 'Бишкек' },
    ])

    expect([...counts]).toEqual([
      ['Бишкек', 2],
      ['Чуйская область', 1],
    ])
  })

  // Новое значение справочника, для которого на карте ещё нет границ, не
  // пропадает из счёта.
  it('should_keep_a_region_that_has_no_shape_on_the_map', () => {
    expect(countByRegion([{ region: 'Новая область' }]).get('Новая область')).toBe(1)
  })

  it('should_return_nothing_for_a_day_without_visits', () => {
    expect(countByRegion([]).size).toBe(0)
  })
})
