import type { TaskCount } from './types'

/**
 * Как выглядит узел по его цифрам.
 *
 * `neutral` — не «всё хорошо», а «мерить нечего»: метрики не пришли или задач
 * за период не было вовсе. Отдельное состояние, потому что зелёный узел без
 * единой задачи врал бы ровно про то, ради чего экран открывают.
 */
export type OrgNodeStatus = 'ok' | 'warning' | 'danger' | 'neutral'

/**
 * Границы в долях от нуля до единицы.
 *
 * Читаются как «ниже этой доли»: закрыто меньше `warning` — предупреждение,
 * меньше `danger` — опасность.
 */
export interface StatusThresholds {
  warning: number
  danger: number
}

/**
 * Значения по умолчанию у ядра — заведомо мягкие.
 *
 * Настоящие пороги подбираются на странице, которая их показывает: у
 * мониторинга задач они свои и вынесены в константы страницы. Здесь важно лишь
 * то, что компонент без порогов ведёт себя предсказуемо, а не красит всё
 * подряд в красный.
 */
export const DEFAULT_THRESHOLDS: StatusThresholds = {
  warning: 0.8,
  danger: 0.5,
}

export function statusOf(
  metrics: TaskCount | null | undefined,
  thresholds: StatusThresholds = DEFAULT_THRESHOLDS,
): OrgNodeStatus {
  if (metrics == null) return 'neutral'
  // Ноль задач — нечего закрывать. Делить на ноль нельзя, а объявить «100%»
  // значило бы похвалить за отсутствие работы.
  if (metrics.total <= 0) return 'neutral'

  if (import.meta.env.DEV && thresholds.danger > thresholds.warning) {
    console.warn(
      `[OrgTree] Порог опасности (${thresholds.danger}) выше порога предупреждения ` +
        `(${thresholds.warning}) — предупреждение никогда не покажется.`,
    )
  }

  const ratio = metrics.done / metrics.total
  if (ratio < thresholds.danger) return 'danger'
  if (ratio < thresholds.warning) return 'warning'
  return 'ok'
}

/** Доля закрытого в процентах для полосы прогресса; `null` — мерить нечего. */
export function progressOf(
  metrics: TaskCount | null | undefined,
): number | null {
  if (metrics == null || metrics.total <= 0) return null
  return Math.round((metrics.done / metrics.total) * 100)
}
