interface Searchable {
  number: string
  name: string
}

/**
 * Порядок кабинетов в любом списке выбора — по номеру, как на табличках:
 * «3», «7а», «7б», «10», а не по строке («10» раньше «3») и не по активности.
 */
export function byCabinetNumber(a: { number: string }, b: { number: string }): number {
  return a.number.localeCompare(b.number, 'ru', { numeric: true })
}

/** Кабинеты, где запрос есть в номере или названии, — по номеру; пустой запрос — все. */
export function searchCabinets<T extends Searchable>(cabinets: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  return cabinets
    .filter(
      (cabinet) =>
        !needle ||
        cabinet.number.toLowerCase().includes(needle) ||
        cabinet.name.toLowerCase().includes(needle),
    )
    .sort(byCabinetNumber)
}
