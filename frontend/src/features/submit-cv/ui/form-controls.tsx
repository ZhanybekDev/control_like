import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import { Plus, Trash2 } from 'lucide-react'
import { Button, Card, Input, Label, Textarea } from '@/shared/ui'

// Building blocks shared by the seven questionnaire sections. They are
// presentation only — every one takes its value and error from the caller, so
// all form state stays in react-hook-form.

export function SectionCard({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  // scroll-mt keeps the heading clear of the sticky chip bar when jumped to.
  return (
    <Card id={id} className="scroll-mt-24 gap-5 px-5 py-5">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {children}
    </Card>
  )
}

// The tinted note above sections 2, 4 and 5 in the design.
export function InfoBanner({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-foreground/80">
      {children}
    </p>
  )
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="text-sm text-destructive">{message}</p>
}

// Label + control + error, the layout used by every labelled field.
export function Field({
  id,
  label,
  error,
  required,
  hint,
  className,
  children,
}: {
  id?: string
  label: string
  error?: string
  required?: boolean
  hint?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
      {hint}
      <FieldError message={error} />
    </div>
  )
}

// A closed question rendered as a native select. Native rather than a custom
// popover on purpose: this form is filled in on a phone far more often than at
// a desk, and the OS picker beats anything reimplemented here.
export function NativeSelect({
  id,
  value,
  onChange,
  options,
  invalid,
  className,
  ariaLabel,
}: {
  id?: string
  value: string | undefined
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  invalid?: boolean
  className?: string
  ariaLabel?: string
}) {
  const { t } = useTranslation()
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      className={cn(
        'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30',
        className,
      )}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="" disabled>
        {t('ui.select.placeholder')}
      </option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

// Character counter under the long-answer boxes. `recommended` renders the
// advisory «рекомендуется от N» note — advisory only, it never blocks submit.
// `limit` is the hard ceiling the schema enforces: it is shown up front, because
// learning about it by having a submission rejected is a poor way to find out.
export function CharacterCounter({
  value,
  recommended,
  limit,
}: {
  value: string
  recommended?: number
  limit?: number
}) {
  const length = value.trim().length
  const over = limit !== undefined && length > limit
  const short = !over && recommended !== undefined && length < recommended
  return (
    <p
      className={cn(
        'text-right text-xs',
        over && 'text-destructive',
        short && 'text-amber-500',
        !over && !short && 'text-muted-foreground',
      )}
    >
      {limit === undefined ? `${length} символов` : `${length} / ${limit}`}
      {recommended !== undefined ? ` (рекомендуется от ${recommended})` : ''}
    </p>
  )
}

// A long free-text answer with its counter.
export function LongAnswer({
  id,
  label,
  value,
  recommended,
  limit,
  error,
  registration,
}: {
  id: string
  label: string
  value: string
  recommended?: number
  limit?: number
  error?: string
  registration: Record<string, unknown>
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
      </Label>
      <Textarea id={id} rows={3} aria-invalid={!!error} {...registration} />
      <CharacterCounter value={value} recommended={recommended} limit={limit} />
      <FieldError message={error} />
    </div>
  )
}

// One full-width bordered checkbox row, as in the design.
export function CheckboxRow({
  checked,
  onChange,
  label,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  children?: ReactNode
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors',
        checked
          ? 'border-primary bg-primary/5'
          : 'border-input hover:bg-accent/40',
      )}
    >
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="shrink-0">{label}</span>
      {children}
    </label>
  )
}

// A checkbox group over a fixed option list, optionally with an «Другое:» row
// whose free text counts as an answer on its own.
export function CheckboxGroup({
  options,
  selected,
  onSelectedChange,
  other,
  onOtherChange,
  otherLabel = 'Другое:',
  otherPlaceholder = 'ваш вариант',
  error,
}: {
  options: readonly string[]
  selected: string[]
  onSelectedChange: (values: string[]) => void
  other?: string
  onOtherChange?: (value: string) => void
  otherLabel?: string
  otherPlaceholder?: string
  error?: string
}) {
  const toggle = (option: string, checked: boolean): void => {
    onSelectedChange(
      checked
        ? [...selected, option]
        : selected.filter((value) => value !== option),
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {options.map((option) => (
        <CheckboxRow
          key={option}
          label={option}
          checked={selected.includes(option)}
          onChange={(checked) => toggle(option, checked)}
        />
      ))}
      {onOtherChange ? (
        <CheckboxRow
          label={otherLabel}
          // Ticking «Другое» is expressed by having text: the box mirrors the
          // text so the two can never disagree, and unticking clears it.
          checked={(other ?? '').length > 0}
          onChange={(checked) => {
            if (!checked) onOtherChange('')
          }}
        >
          <Input
            className="h-7 flex-1"
            value={other ?? ''}
            placeholder={otherPlaceholder}
            onChange={(event) => onOtherChange(event.target.value)}
            onClick={(event) => event.stopPropagation()}
          />
        </CheckboxRow>
      ) : null}
      <FieldError message={error} />
    </div>
  )
}

// The 1–5 / 1–10 button strips used by «Самооценка», «Знание языков» and
// «Приоритеты». A rendered button is pressed when it equals the current value.
export function ScaleButtons({
  max,
  value,
  onChange,
  ariaLabel,
  invalid,
  disabledValues,
}: {
  max: number
  value: number | null
  onChange: (value: number) => void
  ariaLabel: string
  invalid?: boolean
  disabledValues?: ReadonlySet<number>
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1.5"
    >
      {Array.from({ length: max }, (_, index) => index + 1).map((score) => {
        const active = value === score
        const disabled = !active && disabledValues?.has(score) === true
        return (
          <button
            key={score}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(score)}
            className={cn(
              'size-8 rounded-lg border text-sm transition-colors',
              active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input hover:bg-accent',
              disabled && 'cursor-not-allowed opacity-30 hover:bg-transparent',
              invalid && !active && 'border-destructive/60',
            )}
          >
            {score}
          </button>
        )
      })}
    </div>
  )
}

// One entry of a repeatable block, as a card rather than a table row: a row of
// six inputs cannot survive a phone screen without horizontal scrolling, and
// these blocks are filled far more often on a phone than at a desk.
export function RowCard({
  title,
  onRemove,
  removeLabel,
  canRemove,
  children,
}: {
  title: string
  onRemove: () => void
  removeLabel: string
  canRemove: boolean
  children: ReactNode
}) {
  return (
    <div className="rounded-lg border border-input p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {title}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={removeLabel}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      {children}
    </div>
  )
}

// A whole repeatable block: heading, the cards, the array-level error and the
// add button. Keeps the six blocks that use it visually identical.
export function RepeatableBlock({
  label,
  required,
  error,
  addLabel,
  onAdd,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  addLabel: string
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-muted-foreground">
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </span>
      <div className="flex flex-col gap-2">{children}</div>
      <FieldError message={error} />
      <div>
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus />
          {addLabel}
        </Button>
      </div>
    </div>
  )
}
