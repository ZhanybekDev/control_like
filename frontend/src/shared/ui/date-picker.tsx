import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  monthNames,
  weekdayNamesShort,
  daysInMonth,
  leadingBlanks,
  toDateValue,
  toDisplayDate,
  todayValue,
} from '@/shared/lib'
import { Button } from './button'
import { Input } from './input'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './dropdown-menu'
import { useTranslation } from 'react-i18next'
import { useIntlLocale } from '@/shared/i18n'

// Нижняя граница выбора года. Поля дат рождения обязаны доставать до людей, которым
// сейчас под сто: листать месяцы до 1990 года стрелками — четыреста нажатий.
const FIRST_YEAR = 1930
const YEARS_AHEAD = 2

type View = 'days' | 'months' | 'years'

/**
 * Выбор даты календарём.
 *
 * Свой вместо `<input type="date">`: нативный в каждом браузере выглядит по-своему,
 * открывается только по маленькой иконке, а его иконку нельзя покрасить под тему.
 *
 * Дата **только выбирается**, набрать её с клавиатуры нельзя: поле доступно для чтения,
 * а клик по нему открывает календарь. Набранная дата — это разбор чужого формата и
 * догадки о неполном вводе; в базу от этого попадали значения, которых человек не имел
 * в виду. Календарь может ответить только существующей датой.
 *
 * Цена решения снята заголовком: год и месяц переключаются нажатием на них, поэтому до
 * 1990 года — четыре нажатия, а не четыреста прокруток. Без этого запрет на ввод сделал
 * бы поле даты рождения непригодным.
 *
 * Значение — 'ГГГГ-ММ-ДД' или пустая строка, тот же формат, что у нативного поля.
 */
export function DatePicker({
  value,
  onChange,
  ariaLabel,
  id,
  invalid = false,
  allowEmpty = false,
  disabled = false,
  className,
}: {
  value: string
  onChange: (value: string) => void
  ariaLabel?: string
  /** Чтобы существующие `<Label htmlFor>` продолжали указывать на поле. */
  id?: string
  /** Проброс `aria-invalid`: формы проекта показывают ошибку именно им. */
  invalid?: boolean
  allowEmpty?: boolean
  disabled?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const months = monthNames(locale)
  const weekdays = weekdayNamesShort(locale)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('days')
  // Отдельного состояния для текста поля нет: набирать нечего, показываем значение.
  const shown = value === '' ? '' : toDisplayDate(value)
  const today = todayValue()
  const base = value === '' ? today : value
  const [shownYear, setShownYear] = useState(() => Number(base.slice(0, 4)))
  const [shownMonth, setShownMonth] = useState(() => Number(base.slice(5, 7)))

  const stepMonth = (delta: number) => {
    const next = shownMonth + delta
    if (next < 1) {
      setShownMonth(12)
      setShownYear(shownYear - 1)
    } else if (next > 12) {
      setShownMonth(1)
      setShownYear(shownYear + 1)
    } else {
      setShownMonth(next)
    }
  }

  const pick = (day: number) => {
    onChange(toDateValue(shownYear, shownMonth, day))
    setOpen(false)
  }

  // При открытии показываем месяц выбранной даты, а не тот, где пролистали в прошлый
  // раз и ничего не выбрали. Точка одна, потому что открыть календарь можно и кнопкой,
  // и самим полем.
  const syncToValue = () => {
    const from = value === '' ? today : value
    setShownYear(Number(from.slice(0, 4)))
    setShownMonth(Number(from.slice(5, 7)))
    setView('days')
  }

  const openCalendar = () => {
    if (disabled) return
    syncToValue()
    setOpen(true)
  }

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (next) syncToValue()
        setOpen(next)
      }}
    >
      <div className={`flex items-center gap-1 ${className ?? ''}`}>
        <Input
          id={id}
          type="text"
          readOnly
          placeholder={t('ui.datePicker.placeholder')}
          aria-label={ariaLabel}
          aria-invalid={invalid}
          aria-haspopup="dialog"
          aria-expanded={open}
          disabled={disabled}
          className={`h-10 flex-1 ${disabled ? '' : 'cursor-pointer'}`}
          value={shown}
          onClick={openCalendar}
          onKeyDown={(event) => {
            // Поле только для чтения, но остаётся в порядке обхода клавиатурой: без
            // этого добраться до календаря можно было бы только мышью.
            if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
              event.preventDefault()
              openCalendar()
            }
          }}
        />
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t('ui.datePicker.open')}
            disabled={disabled}
            className="h-10 w-10 flex-none"
          >
            <CalendarDays className="size-4 opacity-70" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
      </div>

      <DropdownMenuContent align="start" className="w-72 p-3">
        <div className="mb-2 flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('ui.datePicker.previousMonth')}
            disabled={view !== 'days'}
            onClick={() => stepMonth(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="flex-1"
            onClick={() => setView(view === 'months' ? 'days' : 'months')}
          >
            {months[shownMonth - 1]}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setView(view === 'years' ? 'days' : 'years')}
          >
            {shownYear}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('ui.datePicker.nextMonth')}
            disabled={view !== 'days'}
            onClick={() => stepMonth(1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>

        {view === 'days' && (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
              {weekdays.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {Array.from({ length: leadingBlanks(shownYear, shownMonth) }, (_, index) => (
                <span key={`blank-${index}`} />
              ))}
              {Array.from({ length: daysInMonth(shownYear, shownMonth) }, (_, index) => {
                const day = index + 1
                const dayValue = toDateValue(shownYear, shownMonth, day)

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => pick(day)}
                    className={`rounded-md py-1 text-sm hover:bg-accent ${
                      dayValue === value ? 'bg-primary text-primary-foreground' : ''
                    } ${dayValue !== value && dayValue === today ? 'ring-1 ring-ring' : ''}`}
                  >
                    {day}
                  </button>
                )
              })}
            </div>
          </>
        )}

        {view === 'months' && (
          <div className="grid grid-cols-3 gap-1">
            {months.map((name, index) => (
              <Button
                key={name}
                type="button"
                size="sm"
                variant={index + 1 === shownMonth ? 'default' : 'ghost'}
                onClick={() => {
                  setShownMonth(index + 1)
                  setView('days')
                }}
              >
                {name.slice(0, 3)}
              </Button>
            ))}
          </div>
        )}

        {view === 'years' && (
          <YearList
            selected={shownYear}
            onSelect={(year) => {
              setShownYear(year)
              setView('days')
            }}
          />
        )}

        <div className="mt-2 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(today)
              setOpen(false)
            }}
          >
            {t('birthdays.today')}
          </Button>
          {allowEmpty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t('ui.datePicker.clear')}
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
            >
              <X className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function YearList({
  selected,
  onSelect,
}: {
  selected: number
  onSelect: (year: number) => void
}) {
  const listRef = useRef<HTMLDivElement | null>(null)
  const lastYear = new Date().getFullYear() + YEARS_AHEAD
  // От свежих к старым: сроки задач и недавние даты нужны чаще, чем 1930-е.
  const years = Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, index) => lastYear - index)

  useEffect(() => {
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }, [selected])

  return (
    <div ref={listRef} className="grid max-h-48 grid-cols-4 gap-1 overflow-y-auto">
      {years.map((year) => (
        <button
          key={year}
          type="button"
          data-selected={year === selected}
          onClick={() => onSelect(year)}
          className={`rounded-md py-1 text-sm hover:bg-accent ${
            year === selected ? 'bg-primary text-primary-foreground' : ''
          }`}
        >
          {year}
        </button>
      ))}
    </div>
  )
}
