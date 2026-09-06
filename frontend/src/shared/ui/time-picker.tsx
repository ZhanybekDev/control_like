import { useEffect, useRef, useState } from 'react'
import { Clock, X } from 'lucide-react'
import { nowTimeValue, pad } from '@/shared/lib'
import { Button } from './button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './dropdown-menu'
import { useTranslation } from 'react-i18next'

const HOURS = Array.from({ length: 24 }, (_, index) => index)
const MINUTES = Array.from({ length: 60 }, (_, index) => index)

/**
 * Выбор времени.
 *
 * Свой вместо `<input type="time">`: нативный выглядит по-разному в каждом браузере,
 * открывается только по маленькой иконке, а его иконку нельзя покрасить под тему.
 *
 * Два столбца с прокруткой — часы и минуты. Минуты полным списком, а не шагом по пять:
 * приход и уход записываются с точностью до минуты (21:19), и округление испортило бы
 * табель.
 *
 * Значение — 'ЧЧ:ММ' или пустая строка, тот же формат, что у нативного поля.
 */
export function TimePicker({
  value,
  onChange,
  ariaLabel,
  allowEmpty = false,
  className,
}: {
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  /** Разрешить пустое значение — например «смена снова открыта». */
  allowEmpty?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [hour, minute] = value === '' ? [null, null] : value.split(':').map(Number)

  const set = (nextHour: number | null, nextMinute: number | null) => {
    // Выбрали только часы — минуты берём нулевые, иначе значение осталось бы пустым и
    // выбор выглядел бы не сработавшим.
    onChange(`${pad(nextHour ?? 0)}:${pad(nextMinute ?? 0)}`)
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={ariaLabel}
          className={`h-10 justify-between gap-2 font-normal ${className ?? ''}`}
        >
          <span className={value === '' ? 'text-muted-foreground' : undefined}>
            {value === '' ? '--:--' : value}
          </span>
          <Clock className="size-4 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-44 p-2">
        <div className="mb-2 flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(nowTimeValue())
              setOpen(false)
            }}
          >
            {t('misc.seychas')}
          </Button>
          {allowEmpty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t('ui.timePicker.clear')}
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
            >
              <X className="size-4" aria-hidden />
            </Button>
          )}
        </div>

        <div className="flex gap-2">
          <Column
            label={t('ui.timePicker.hours')}
            items={HOURS}
            selected={hour}
            onSelect={(next) => set(next, minute)}
          />
          <Column
            label={t('ui.timePicker.minutes')}
            items={MINUTES}
            selected={minute}
            onSelect={(next) => {
              set(hour, next)
              setOpen(false)
            }}
          />
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Column({
  label,
  items,
  selected,
  onSelect,
}: {
  label: string
  items: number[]
  selected: number | null
  onSelect: (value: number) => void
}) {
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    // Выбранное значение подкручивается в вид: иначе в списке из шестидесяти минут
    // текущее приходится искать глазами.
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }, [selected])

  return (
    <div className="flex-1">
      <p className="mb-1 text-center text-xs text-muted-foreground">{label}</p>
      <div ref={listRef} className="max-h-48 overflow-y-auto rounded-md border">
        {items.map((item) => (
          <button
            key={item}
            type="button"
            data-selected={selected === item}
            onClick={() => onSelect(item)}
            className={`block w-full px-2 py-1 text-center text-sm hover:bg-accent ${
              selected === item ? 'bg-primary text-primary-foreground' : ''
            }`}
          >
            {pad(item)}
          </button>
        ))}
      </div>
    </div>
  )
}
