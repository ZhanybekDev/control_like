import { SearchableSelect } from '@/shared/ui'
import { useTranslation } from 'react-i18next'
import { pssiDisplayName } from '@/shared/lib'
import { subdivisionOptions } from '../model/subdivisions'
import { useConfigOptions } from '../model/queries'
import { useNameLabels } from '../model/localized-names'
import type { ConfigCategory } from '../model/types'

// A dropdown backed by the editable option list for a category. Any stored value
// that is no longer in the list (a legacy or since-deleted option) is still shown
// and selectable, so editing an existing record never silently drops its value.
//
// Со списком работает `SearchableSelect`: подразделений и должностей десятки, и
// в нативном `<select>` нужную строку можно найти только прокруткой. API поля не
// изменился, поэтому все восемь мест, где оно стоит, получили поиск без правок.
export function ConfigOptionSelect({
  id,
  category,
  value,
  onChange,
  disabled,
  invalid,
  ariaLabel,
  placeholder,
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
  const { t } = useTranslation()
  const { data, isLoading, isError } = useConfigOptions()
  const names = useNameLabels()
  // Подпись — на языке сайта, значение — исходное: его и хранит карточка.
  const labelOf = (option: string): string => {
    if (category === 'position') return names.position(option)
    const label = names.subdivision(option)
    // Нет перевода на русском сайте — прежняя подпись: ү/ө/ң русскими буквами.
    return label === option && names.language === 'ru' ? pssiDisplayName(option) : label
  }

  const rows = (data ?? []).filter((option) => option.category === category)
  const options = category === 'subdivision' && rows.some((row) => row.regionId != null)
    ? subdivisionOptions(rows, t('subdivisions.unassigned'), labelOf, names.region)
    : rows.map((row) => ({ value: row.value, label: labelOf(row.value) }))
  const values = value && !options.some((option) => option.value === value)
    ? [{ value, label: labelOf(value) }, ...options]
    : options

  return (
    <SearchableSelect
      id={id}
      ariaLabel={ariaLabel}
      className={className}
      value={value}
      onChange={onChange}
      disabled={disabled}
      invalid={invalid}
      loading={isLoading}
      options={values}
      placeholder={
        isError ? t('ui.select.loadFailed') : (placeholder ?? t('ui.select.placeholder'))
      }
      searchPlaceholder={t('ui.select.search')}
      emptyMessage={t('ui.select.empty')}
    />
  )
}
