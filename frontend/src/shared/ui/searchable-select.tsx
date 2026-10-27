import {
  useEffect,
  Fragment,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import { cn } from '@/shared/lib'
import { useTranslation } from 'react-i18next'

export interface SearchableSelectOption {
  value: string
  label: string
  // Вторая строка в пункте — должность, ПССИ и прочее, что помогает различить
  // однофамильцев. Ищется наравне с подписью.
  hint?: string
  group?: string
}

/**
 * Ниже этого числа вариантов поле поиска не показывается.
 *
 * Строка поиска над списком из трёх пунктов — это лишний элемент управления и
 * лишний фокус на пути к цели. Порог, а не всегда-показывать: список приходит из
 * настроек и в разных организациях разной длины.
 */
const SEARCH_MIN_OPTIONS = 8

const PANEL_GAP = 4
const VIEWPORT_MARGIN = 12

// Размеры для оценки высоты панели до того, как она нарисована. Направление
// (вниз или вверх) выбирается по ним, поэтому это не «примерно», а конкретные
// высоты строк из разметки ниже: пункт, вторая строка пункта с подсказкой,
// поле поиска и вертикальные отступы списка с рамками.
const OPTION_HEIGHT = 36
const OPTION_HINT_HEIGHT = 16
const GROUP_HEADER_HEIGHT = 28
const SEARCH_HEIGHT = 37
const PANEL_CHROME = 10

// Сколько список показывает, пока места вдоволь.
const LIST_MAX_HEIGHT = 240

// Ниже этого панель внутри диалога уже не список, а щель: тогда границей
// становится окно, и панель выходит за край диалога — показать три строки
// хуже, чем выйти за рамку.
const MIN_ROOM_INSIDE_DIALOG = 160

interface PanelPlacement {
  openUp: boolean
  /** Сколько по вертикали отдано самому списку вариантов. */
  listMaxHeight: number
  /** Координаты для портала; `null` — панель рисуется на месте, в диалоге. */
  fixed: { left: number; width: number; top: number } | null
}

/** Высота, которую панель займёт с этими вариантами. */
function estimatePanelHeight(
  options: readonly SearchableSelectOption[],
  hasSearch: boolean,
): number {
  const rows = options.reduce(
    (sum, option, index) =>
      sum + OPTION_HEIGHT + (option.hint === undefined ? 0 : OPTION_HINT_HEIGHT) +
      (option.group !== undefined && (index === 0 || options[index - 1].group !== option.group) ? GROUP_HEADER_HEIGHT : 0),
    0,
  )
  return (
    Math.min(rows, LIST_MAX_HEIGHT) +
    (hasSearch ? SEARCH_HEIGHT : 0) +
    PANEL_CHROME
  )
}

/**
 * Границы, за которые панели выходить нельзя: окно, а внутри диалога — сам
 * диалог.
 *
 * Диалог рисуется поверх затемнённого фона, и список, вылезший за его нижний
 * край, повисает в пустоте — так это и выглядело у подвала таблицы с
 * пагинацией.
 */
function boundsOf(trigger: HTMLElement, rect: DOMRect): { top: number; bottom: number } {
  const viewport = {
    top: VIEWPORT_MARGIN,
    bottom: window.innerHeight - VIEWPORT_MARGIN,
  }
  const dialog = trigger
    .closest('[data-slot="dialog-content"]')
    ?.getBoundingClientRect()
  if (dialog === undefined) return viewport

  const inside = {
    top: Math.max(viewport.top, dialog.top),
    bottom: Math.min(viewport.bottom, dialog.bottom),
  }
  const room = Math.max(rect.top - inside.top, inside.bottom - rect.bottom)
  return room >= MIN_ROOM_INSIDE_DIALOG ? inside : viewport
}

// Приведение к нижнему регистру с учётом локали: обычный toLowerCase не трогает
// часть кириллических пар так, как ожидает читатель.
const fold = (value: string): string => value.toLocaleLowerCase('ru')

/**
 * Куда и какого размера рисовать панель: с какой стороны от поля, сколько
 * отдать списку и — для портала — по каким координатам.
 *
 * Направление считается по фактической потребности этих вариантов, а не по
 * одной константе на все случаи: у подвала таблицы их четыре, у справочника
 * подразделений — почти шесть десятков, и место снизу им нужно очень разное.
 */
function measure(
  trigger: HTMLElement | null,
  needed: number,
  portalled: boolean,
): PanelPlacement | null {
  if (trigger === null) return null

  const rect = trigger.getBoundingClientRect()
  const bounds = boundsOf(trigger, rect)
  const spaceBelow = bounds.bottom - rect.bottom - PANEL_GAP
  const spaceAbove = rect.top - bounds.top - PANEL_GAP
  const openUp = spaceBelow < needed && spaceAbove > spaceBelow

  const available = openUp ? spaceAbove : spaceBelow
  const chrome = needed - Math.min(needed - PANEL_CHROME, LIST_MAX_HEIGHT)
  const listMaxHeight = Math.max(
    OPTION_HEIGHT,
    Math.min(LIST_MAX_HEIGHT, available - chrome),
  )

  return {
    openUp,
    listMaxHeight,
    fixed: portalled
      ? {
          left: rect.left,
          width: rect.width,
          top: openUp ? rect.top : rect.bottom,
        }
      : null,
  }
}

/** Стиль панели в портале: она `fixed`, и место ей считаем сами. */
function panelStyle(placement: PanelPlacement): CSSProperties | undefined {
  const { fixed, openUp } = placement
  if (fixed === null) return undefined

  return {
    position: 'fixed',
    left: fixed.left,
    width: fixed.width,
    ...(openUp
      ? { bottom: window.innerHeight - fixed.top + PANEL_GAP }
      : { top: fixed.top + PANEL_GAP }),
  }
}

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
  placeholder,
  searchPlaceholder,
  emptyMessage,
  ariaLabel,
  disabled = false,
  invalid = false,
  loading = false,
  loadingMessage,
  size = 'default',
  wrapLabels = false,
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
  /** `sm` — для плотных мест вроде подвала таблицы, где рядом стоят кнопки 28px. */
  size?: 'default' | 'sm'
  /** Allow long administrative names to wrap instead of hiding their ending. */
  wrapLabels?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  // Подписи по умолчанию берутся из переводов, а не из значений параметров:
  // иначе они остались бы русскими на кыргызском интерфейсе.
  const placeholderText = placeholder ?? t('ui.select.placeholder')
  const searchText = searchPlaceholder ?? t('ui.select.search')
  const emptyText = emptyMessage ?? t('ui.select.empty')
  const loadingText = loadingMessage ?? t('ui.select.loading')

  const reactId = useId()
  const listboxId = `${reactId}-listbox`

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [placement, setPlacement] = useState<PanelPlacement | null>(null)
  // Куда рисовать панель. `null` — на месте, внутри формы.
  //
  // Внутри диалога портал в body неприменим: Radix держит там ловушку фокуса и
  // гасит указатель на всём body, поэтому в поле поиска нельзя было бы ни
  // попасть фокусом, ни кликнуть по варианту. Зато и обрезать там некому — у
  // DialogContent нет overflow. Снаружи наоборот: карточка формы (`Card`)
  // скрывает всё, что выходит за её край, и спасает только портал.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const showSearch = options.length >= SEARCH_MIN_OPTIONS || options.some((option) => option.group !== undefined)
  const neededHeight = estimatePanelHeight(options, showSearch)

  const filtered = useMemo(() => {
    const needle = fold(query.trim())
    if (needle === '') return options
    return options.filter(
      (option) =>
        fold(option.label).includes(needle) ||
        (option.hint !== undefined && fold(option.hint).includes(needle)) ||
        (option.group !== undefined && fold(option.group).includes(needle)),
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
        ? loadingText
        : placeholderText
      : (selected?.label ?? value)

  // Закрытие по клику мимо. pointerdown, а не click: иначе нажатие по другому
  // полю сначала закрывает список, а сам фокус до поля не доходит.
  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      // Панель может лежать в портале, и тогда корень её не содержит — иначе
      // первый же клик по варианту закрывал бы список.
      if (
        !rootRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Пока список открыт в портале, он должен держаться за поле: страница под ним
  // прокручивается, окно меняет размер, а панель нарисована по координатам.
  useEffect(() => {
    if (!open || portalTarget === null) return

    const reposition = () =>
      setPlacement(measure(triggerRef.current, neededHeight, true))
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open, portalTarget, neededHeight])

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

    const insideDialog = triggerRef.current?.closest('[role="dialog"]') != null
    setPortalTarget(insideDialog ? null : document.body)
    // Направление и высота считаются в обоих случаях: внутри диалога панель
    // тоже обязана открываться вверх, когда снизу её ждёт только затемнённый
    // фон под краем окна.
    setPlacement(measure(triggerRef.current, neededHeight, !insideDialog))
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

  // Панель одна, а показывается двумя способами — на месте или через портал.
  const panel = (
    <div
      ref={panelRef}
      style={placement === null ? undefined : panelStyle(placement)}
      className={cn(
        'z-50 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg',
        placement?.fixed == null && 'absolute w-full',
        placement?.fixed == null &&
          (placement?.openUp ? 'bottom-full mb-1' : 'top-full mt-1'),
      )}
    >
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
            aria-label={searchText}
            aria-controls={listboxId}
            aria-autocomplete="list"
            placeholder={searchText}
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
        style={
          placement === null
            ? undefined
            : { maxHeight: placement.listMaxHeight }
        }
        className="overflow-y-auto overscroll-contain py-1"
      >
        {filtered.length === 0 ? (
          <li className="px-3 py-2 text-sm text-muted-foreground">
            {emptyText}
          </li>
        ) : (
          filtered.map((option, index) => {
            const isSelected = option.value === value
            return (
              <Fragment key={option.value}>
              {option.group !== undefined && (index === 0 || filtered[index - 1].group !== option.group) ? (
                <li role="presentation" className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">{option.group}</li>
              ) : null}
              <li
                role="option"
                aria-selected={isSelected}
                data-active={index === activeIndex}
                onPointerEnter={() => setActiveIndex(index)}
                onClick={() => pick(option)}
                className={cn(
                  'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm',
                  wrapLabels && 'items-start py-2.5',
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
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(wrapLabels ? 'whitespace-normal leading-snug' : 'truncate')}
                    title={option.label}
                  >
                    {option.label}
                  </span>
                  {option.hint ? (
                    <span
                      className={cn(
                        'text-xs text-muted-foreground',
                        wrapLabels ? 'mt-0.5 whitespace-normal' : 'truncate',
                      )}
                    >
                      {option.hint}
                    </span>
                  ) : null}
                </span>
              </li>
              </Fragment>
            )
          })
        )}
      </ul>
    </div>
  )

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
          'flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent text-left text-sm outline-none transition-colors',
          size === 'sm'
            ? 'h-8 px-2'
            : wrapLabels
              ? 'min-h-11 px-3 py-2'
              : 'h-9 px-3',
          'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
          'disabled:opacity-60 aria-invalid:border-destructive dark:bg-input/30',
        )}
      >
        <span
          title={value === '' ? undefined : triggerLabel}
          className={cn(
            wrapLabels ? 'whitespace-normal leading-snug' : 'truncate',
            value === '' && 'text-muted-foreground',
          )}
        >
          {triggerLabel}
        </span>
        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden="true" />
      </button>

      {open
        ? portalTarget
          ? createPortal(panel, portalTarget)
          : panel
        : null}
    </div>
  )
}
