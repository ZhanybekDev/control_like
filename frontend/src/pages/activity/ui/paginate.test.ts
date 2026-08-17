import { describe, expect, it } from 'vitest'
import { paginate } from './paginate'

const rows = Array.from({ length: 23 }, (_, index) => index + 1)

describe('paginate', () => {
  it('первая страница отдаёт ровно pageSize элементов', () => {
    const page = paginate(rows, 1, 10)

    expect(page.items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(page).toMatchObject({ page: 1, pages: 3, from: 1, to: 10, total: 23 })
  })

  it('последняя страница может быть неполной', () => {
    const page = paginate(rows, 3, 10)

    expect(page.items).toEqual([21, 22, 23])
    expect(page).toMatchObject({ from: 21, to: 23, pages: 3 })
  })

  it('номер за концом списка приводится к последней странице', () => {
    // Смена месяца или фильтра сокращает список: без приведения таблица показала бы
    // пустоту вместо данных.
    const page = paginate(rows, 99, 10)

    expect(page.page).toBe(3)
    expect(page.items).toEqual([21, 22, 23])
  })

  it.each([0, -5, 0.4])('некорректный номер (%s) приводится к первой странице', (value) => {
    expect(paginate(rows, value, 10).page).toBe(1)
  })

  it('пустой список — одна страница и нулевые границы', () => {
    const page = paginate([], 1, 10)

    expect(page).toMatchObject({ items: [], page: 1, pages: 1, from: 0, to: 0, total: 0 })
  })

  it('список короче страницы целиком попадает на первую', () => {
    const page = paginate([1, 2, 3], 1, 10)

    expect(page).toMatchObject({ items: [1, 2, 3], pages: 1, from: 1, to: 3 })
  })

  it('размер страницы, кратный длине, не создаёт лишнюю пустую страницу', () => {
    expect(paginate(rows.slice(0, 20), 1, 10).pages).toBe(2)
  })

  it('не мутирует исходный список', () => {
    const original = [...rows]
    paginate(rows, 2, 10)

    expect(rows).toEqual(original)
  })
})
