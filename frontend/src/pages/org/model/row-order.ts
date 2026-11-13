/**
 * Куда встанет блок, отпущенный в точке `x`: столько соседей, сколько
 * центров левее точки. `centers` — центры соседей по ряду без самого
 * перетаскиваемого блока, слева направо.
 */
export function dropIndex(centers: readonly number[], x: number): number {
  return centers.filter((center) => center < x).length
}

/** Ряд, где блок `id` переставлен на место `to`; без блока — ряд как был. */
export function reorderRow<T extends { id: number }>(
  row: readonly T[],
  id: number,
  to: number,
): T[] {
  const moving = row.find((item) => item.id === id)
  if (moving === undefined) return [...row]
  const rest = row.filter((item) => item.id !== id)
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, moving)
  return rest
}
