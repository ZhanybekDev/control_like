import * as React from 'react'
import { Progress as ProgressPrimitive } from 'radix-ui'

import { cn } from '@/shared/lib/utils'

/**
 * Полоса выполнения.
 *
 * `value` в процентах; `null` (значение по умолчанию у Radix) — состояние
 * «неизвестно», и полоса рисуется пустой. Это не то же самое, что ноль, и
 * подменять одно другим нельзя: «ничего не сделано» и «нечего показывать» —
 * разные ответы.
 *
 * Цвет полосы задаётся снаружи классом на `indicatorClassName`: у одного и того
 * же прогресса разный смысл в разных местах, и зашивать его сюда значило бы
 * решать за вызывающего.
 */
function Progress({
  className,
  indicatorClassName,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  indicatorClassName?: string
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={cn(
        'relative h-1.5 w-full overflow-hidden rounded-full bg-muted',
        className,
      )}
      value={value}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          'h-full w-full flex-1 rounded-full bg-primary transition-transform duration-300',
          indicatorClassName,
        )}
        style={{ transform: `translateX(-${100 - (value ?? 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
