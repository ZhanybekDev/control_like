import { SearchableSelect } from '@/shared/ui'
import { useTranslation } from 'react-i18next'
import { pssiDisplayName } from '@/shared/lib'
import { useConfigOptions } from '../model/queries'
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
  const { t } = useTranslation()
  const { data, isLoading, isError } = useConfigOptions()

  const options = (data ?? [])
    .filter((option) => option.category === category)
    .map((option) => option.value)
  const values =
    value && !options.includes(value) ? [value, ...options] : options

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
      options={values.map((option) => ({
        value: option,
        label: category === 'subdivision' ? pssiDisplayName(option) : option,
      }))}
      placeholder={isError ? 'Не удалось загрузить список' : placeholder}
      searchPlaceholder={t('ui.select.search')}
      emptyMessage={t('ui.select.empty')}
    />
  )
}
