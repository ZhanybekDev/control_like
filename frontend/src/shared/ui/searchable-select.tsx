import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { cn } from '@/shared/lib'

export interface SearchableSelectOption {
  value: string
  label: string
  // Вторая строка в пункте — должность, ПССИ и прочее, что помогает различить
  // однофамильцев. Ищется наравне с подписью.
  hint?: string
}

/**
 * Ниже этого числа вариантов поле поиска не показывается.
 *
 * Строка поиска над списком из трёх пунктов — это лишний элемент управления и
 * лишний фокус на пути к цели. Порог, а не всегда-показывать: список приходит из
 * настроек и в разных организациях разной длины.
 */
const SEARCH_MIN_OPTIONS = 8

// Приведение к нижнему регистру с учётом локали: обычный toLowerCase не трогает
// часть кириллических пар так, как ожидает читатель.
const fold = (value: string): string => value.toLocaleLowerCase('ru')

/**
 * Выпадающий список с поиском.
 *
 * Нативный `<select>` на длинном списке (сорок сотрудников, все подразделения)
 * заставляет листать глазами: найти в нём нужную строку можно только прокруткой,
 * а на мобильном — прокруткой вслепую. Здесь по мере ввода остаются только
 * подходящие пункты.
 *
 * Значение хранится строкой, как в `<select>`, поэтому вызывающий код не
 * меняется при переходе. Значение, которого нет в списке (удалённое или
 * унаследованное), показывается как есть и не теряется молча.
 */
export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Выберите…',
  searchPlaceholder = 'Поиск…',
  emptyMessage = 'Ничего не найдено',
  ariaLabel,
  disabled = false,
  invalid = false,
  loading = false,
  loadingMessage = 'Загрузка…',
  className,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  options: SearchableSelectOption[]
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  ariaLabel?: string
  disabled?: boolean
  invalid?: boolean
  loading?: boolean
  loadingMessage?: string
  className?: string
}) {
  const reactId = useId()
  const listboxId = `${reactId}-listbox`

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const showSearch = options.length >= SEARCH_MIN_OPTIONS

  const filtered = useMemo(() => {
    const needle = fold(query.trim())
    if (needle === '') return options
    return options.filter(
      (option) =>
        fold(option.label).includes(needle) ||
        (option.hint !== undefined && fold(option.hint).includes(needle)),
    )
  }, [options, query])

  const selected = options.find((option) => option.value === value)
  // Значение, которого больше нет в списке, показываем как есть: иначе правка
  // старой записи молча стёрла бы её подразделение.
  //
  // «Загрузка…» перекрывает только пустое поле. Пока список вариантов едет с
  // сервера, уже сохранённое значение обязано быть видно — иначе форма правки
  // на секунду выглядит незаполненной, и человек начинает вводить заново.
  const triggerLabel =
    value === ''
      ? loading
        ? loadingMessage
        : placeholder
      : (selected?.label ?? value)

  // Закрытие по клику мимо. pointerdown, а не click: иначе нажатие по другому
  // полю сначала закрывает список, а сам фокус до поля не доходит.
  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Фокус уезжает в поиск, чтобы можно было печатать сразу после открытия.
  useEffect(() => {
    if (open && showSearch) inputRef.current?.focus()
  }, [open, showSearch])

  // Активный пункт держим в видимой части списка — иначе стрелки уводят
  // выделение за край, и человек листает вслепую.
  useEffect(() => {
    if (!open) return
    const active = listRef.current?.querySelector('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex, query])

  function openList() {
    if (disabled || loading) return
    const current = options.findIndex((option) => option.value === value)
    setQuery('')
    setActiveIndex(current === -1 ? 0 : current)
    setOpen(true)
  }

  function closeList() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function pick(option: SearchableSelectOption) {
    onChange(option.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeList()
      return
    }

    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openList()
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, filtered.length - 1))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(filtered.length - 1)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const option = filtered[activeIndex]
      if (option) pick(option)
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-invalid={invalid || undefined}
        disabled={disabled || loading}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 text-left text-sm outline-none transition-colors',
          'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
          'disabled:opacity-60 aria-invalid:border-destructive dark:bg-input/30',
        )}
      >
        <span
          title={value === '' ? undefined : triggerLabel}
          className={cn('truncate', value === '' && 'text-muted-foreground')}
        >
          {triggerLabel}
        </span>
        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
      </button>

      {open ? (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg">
          {showSearch ? (
            <div className="relative border-b">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                aria-label={searchPlaceholder}
                aria-controls={listboxId}
                aria-autocomplete="list"
                placeholder={searchPlaceholder}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setActiveIndex(0)
                }}
                onKeyDown={onKeyDown}
                className="h-9 w-full bg-transparent pl-8 pr-3 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          ) : null}

          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-60 overflow-y-auto py-1"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">
                {emptyMessage}
              </li>
            ) : (
              filtered.map((option, index) => {
                const isSelected = option.value === value
                return (
                  <li
                    key={option.value}
                    role="option"
                    aria-selected={isSelected}
                    data-active={index === activeIndex}
                    onPointerEnter={() => setActiveIndex(index)}
                    onClick={() => pick(option)}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm',
                      index === activeIndex && 'bg-accent text-accent-foreground',
                    )}
                  >
                    <Check
                      className={cn(
                        'size-4 shrink-0',
                        isSelected ? 'opacity-100' : 'opacity-0',
                      )}
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate" title={option.label}>
                        {option.label}
                      </span>
                      {option.hint ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {option.hint}
                        </span>
                      ) : null}
                    </span>
                  </li>
                )
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
