import { useTranslation } from 'react-i18next'
import { SearchableSelect } from '@/shared/ui'
import { cabinetLabel } from '../lib/label'
import { useCabinets } from '../model/queries'

// Значение «без кабинета» — отдельный пункт, а не пустое поле: снять человека
// с кабинета — такое же осознанное решение, как пересадить.
const NO_CABINET = 'none'

/** id кабинета из значения списка; null — «без кабинета». */
export function cabinetIdOf(value: string): number | null {
  return value === NO_CABINET ? null : Number(value)
}

export function cabinetValueOf(cabinetId: number | null | undefined): string {
  return cabinetId == null ? NO_CABINET : String(cabinetId)
}

/** Выбор кабинета, в котором сидит сотрудник. */
export function CabinetSelect({
  id,
  value,
  onChange,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const cabinets = useCabinets()
  return (
    <SearchableSelect
      id={id}
      value={value}
      onChange={onChange}
      ariaLabel={t('cabinets.field')}
      loading={cabinets.isLoading}
      searchPlaceholder={t('cabinets.search')}
      emptyMessage={t('cabinets.nothingFound')}
      options={[
        { value: NO_CABINET, label: t('cabinets.none') },
        ...(cabinets.data ?? []).map((cabinet) => ({
          value: String(cabinet.id),
          label: cabinetLabel(t, cabinet),
        })),
      ]}
    />
  )
}
