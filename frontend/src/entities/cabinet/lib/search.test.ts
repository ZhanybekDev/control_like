import { describe, expect, it } from 'vitest'
import { byCabinetNumber, searchCabinets } from './search'

const cabinets = [
  { id: 1, number: '10', name: 'Отдел кадров' },
  { id: 2, number: '7б', name: 'Склад инвентаря' },
  { id: 3, number: '3', name: 'Бухгалтерия' },
  { id: 4, number: '7а', name: 'Склад ГСМ' },
]

describe('byCabinetNumber', () => {
  it('should_order_like_door_plates_not_like_strings', () => {
    expect([...cabinets].sort(byCabinetNumber).map((cabinet) => cabinet.number)).toEqual([
      '3',
      '7а',
      '7б',
      '10',
    ])
  })
})

describe('searchCabinets', () => {
  it('should_return_every_cabinet_by_number_for_an_empty_query', () => {
    expect(searchCabinets(cabinets, '  ').map((cabinet) => cabinet.id)).toEqual([3, 4, 2, 1])
  })

  it('should_match_number_or_name_ignoring_case', () => {
    expect(searchCabinets(cabinets, 'СКЛАД').map((cabinet) => cabinet.number)).toEqual(['7а', '7б'])
    expect(searchCabinets(cabinets, '7а').map((cabinet) => cabinet.name)).toEqual(['Склад ГСМ'])
    expect(searchCabinets(cabinets, 'юрид')).toEqual([])
  })

  it('should_not_reorder_the_list_it_was_given', () => {
    searchCabinets(cabinets, '')
    expect(cabinets.map((cabinet) => cabinet.number)).toEqual(['10', '7б', '3', '7а'])
  })
})
