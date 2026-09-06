import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { monthNames, formatMonthValue, toMonthValue } from '@/shared/lib'
import { Button } from './button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from './dropdown-menu'
import { useTranslation } from 'react-i18next'
import { useIntlLocale } from '@/shared/i18n'

/**
 * Выбор месяца и года.
 *
 * Своя реализация вместо `<input type="month">`: тот в Safari (и на iOS) рисуется
 * обычным текстовым полем без всякого выбора — человек видит поле и не понимает, что
 * туда вводить. Здесь при нажатии сразу видно и год, и все месяцы.
 *
 * Значение — 'ГГГГ-ММ', тот же формат, что у нативного input, поэтому вызывающий код
 * не меняется.
 */
export function MonthPicker({
  value,
  onChange,
  max,
}: {
  value: string
  onChange: (value: string) => void
  /** Верхняя граница выбора, 'ГГГГ-ММ'. Месяцы позже — недоступны: данных за будущее нет. */
  max?: string
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(() => Number(value.slice(0, 4)))

  const limit = max ?? currentMonthValue()
  const [maxYear, maxMonth] = limit.split('-').map(Number)
  const selected = { year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)) }

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        // При открытии показываем год выбранного значения, а не тот, где человек
        // остановился в прошлый раз и ничего не выбрал.
        if (next) setYear(selected.year)
        setOpen(next)
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-2">
          <CalendarDays className="size-4" aria-hidden />
          {formatMonthValue(value, locale)}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64 p-3">
        <div className="mb-2 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('ui.monthPicker.previousYear')}
            onClick={() => setYear(year - 1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="font-semibold">{year}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('ui.monthPicker.nextYear')}
            disabled={year >= maxYear}
            onClick={() => setYear(year + 1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>

        {/* Класс литералом: Tailwind собирает только те, что встречает в тексте, и
            `grid-cols-${n}` не сгенерировался бы вовсе. */}
        <div className="grid grid-cols-3 gap-1">
          {monthNames(locale).map((name, index) => {
            const month = index + 1
            const isSelected = selected.year === year && selected.month === month
            const isFuture = year > maxYear || (year === maxYear && month > maxMonth)

            return (
              <Button
                key={name}
                type="button"
                variant={isSelected ? 'default' : 'ghost'}
                size="sm"
                disabled={isFuture}
                title={isFuture ? t('ui.monthPicker.futureDisabled') : undefined}
                onClick={() => {
                  onChange(toMonthValue(year, month))
                  setOpen(false)
                }}
              >
                {name.slice(0, 3)}
              </Button>
            )
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function currentMonthValue(now = new Date()): string {
  return toMonthValue(now.getFullYear(), now.getMonth() + 1)
}
