import { FILL_STEPS } from '../model/constants'

const STEP_COUNT = FILL_STEPS.length

/**
 * Ступень заливки области: 0 — выездов нет (нейтральный цвет), 1…5 — доля от
 * самой загруженной области дня. Шкала относительная: день с десятью выездами
 * и день с тысячей одинаково показывают, где их больше.
 */
export function fillStep(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  return Math.min(STEP_COUNT, Math.max(1, Math.ceil((count / max) * STEP_COUNT)))
}

export interface FillRange {
  step: number
  from: number
  to: number
}

/**
 * Границы ступеней для легенды — целые числа выездов, попадающие в каждую
 * ступень при этом `max`. Пустые ступени (при `max` меньше пяти) пропущены.
 */
export function fillRanges(max: number): FillRange[] {
  if (max <= 0) return []
  const ranges: FillRange[] = []
  for (let step = 1; step <= STEP_COUNT; step += 1) {
    const from = Math.floor((max * (step - 1)) / STEP_COUNT) + 1
    const to = Math.floor((max * step) / STEP_COUNT)
    if (from <= to) ranges.push({ step, from, to })
  }
  return ranges
}
