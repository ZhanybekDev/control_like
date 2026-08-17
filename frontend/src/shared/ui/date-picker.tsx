import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  MONTHS_NOMINATIVE,
  WEEKDAYS_SHORT,
  daysInMonth,
  formatDateInput,
  leadingBlanks,
  parseDateInput,
  toDateValue,
  toDisplayDate,
  todayValue,
} from '@/shared/lib'
import { Button } from './button'
import { Input } from './input'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './dropdown-menu'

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
 * Дату можно **набрать** («17082026» само станет «17.08.2026») или выбрать календарём.
 * Обе возможности обязательны: дату рождения быстрее напечатать, а срок задачи — выбрать
 * глазами. Год и месяц в календаре переключаются нажатием на заголовок, иначе до 1990
 * года пришлось бы листать месяцы четыреста раз.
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
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('days')
  // Текст поля живёт отдельно от значения: пока дата набрана не до конца, наверх отдавать
  // нечего, но показывать набранное нужно.
  const [typed, setTyped] = useState(() => (value === '' ? '' : toDisplayDate(value)))
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    // Значение сменилось снаружи (календарь, сброс формы) — подхватываем без эффекта,
    // чтобы не мигать старым текстом лишний рендер.
    setLastValue(value)
    setTyped(value === '' ? '' : toDisplayDate(value))
  }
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

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        // При открытии показываем месяц выбранной даты, а не тот, где пролистали в
        // прошлый раз и ничего не выбрали.
        if (next) {
          const from = value === '' ? today : value
          setShownYear(Number(from.slice(0, 4)))
          setShownMonth(Number(from.slice(5, 7)))
          setView('days')
        }
        setOpen(next)
      }}
    >
      <div className={`flex items-center gap-1 ${className ?? ''}`}>
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          placeholder="дд.мм.гггг"
          aria-label={ariaLabel}
          aria-invalid={invalid}
          disabled={disabled}
          className="h-10 flex-1"
          value={typed}
          onChange={(event) => {
            const next = formatDateInput(event.target.value)
            setTyped(next)
            // Пустое поле — это очистка. Неполную дату наверх не отдаём: она превратилась
            // бы в мусор в модели или в догадку о пропущенных цифрах.
            if (next === '') onChange('')
            else {
              const parsed = parseDateInput(next)
              if (parsed !== null) onChange(parsed)
            }
          }}
        />
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Открыть календарь"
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
            aria-label="Предыдущий месяц"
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
            {MONTHS_NOMINATIVE[shownMonth - 1]}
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
            aria-label="Следующий месяц"
            disabled={view !== 'days'}
            onClick={() => stepMonth(1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>

        {view === 'days' && (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
              {WEEKDAYS_SHORT.map((day) => (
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
            {MONTHS_NOMINATIVE.map((name, index) => (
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
            Сегодня
          </Button>
          {allowEmpty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Очистить дату"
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
