import { cn } from '@/shared/lib'
import { useConfigOptions } from '../model/queries'
import type { ConfigCategory } from '../model/types'

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 aria-invalid:border-destructive dark:bg-input/30'

// A dropdown backed by the editable option list for a category. Any stored value
// that is no longer in the list (a legacy or since-deleted option) is still shown
// and selectable, so editing an existing record never silently drops its value.
export function ConfigOptionSelect({
  id,
  category,
  value,
  onChange,
  disabled,
  invalid,
  ariaLabel,
  placeholder = 'Выберите…',
  className,
}: {
  id?: string
  category: ConfigCategory
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  ariaLabel?: string
  placeholder?: string
  className?: string
}) {
  const { data, isLoading, isError } = useConfigOptions()

  const options = (data ?? [])
    .filter((option) => option.category === category)
    .map((option) => option.value)
  const values =
    value && !options.includes(value) ? [value, ...options] : options

  return (
    <select
      id={id}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      className={cn(selectClass, className)}
      value={value}
      disabled={disabled || isLoading}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="" disabled>
        {isLoading
          ? 'Загрузка…'
          : isError
            ? 'Не удалось загрузить список'
            : placeholder}
      </option>
      {values.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}
