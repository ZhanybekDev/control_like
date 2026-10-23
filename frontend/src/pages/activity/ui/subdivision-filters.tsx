import { type ConfigOption, groupSubdivisionOptions } from '@/entities/config-option'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Label, SearchableSelect } from '@/shared/ui'
import type { SubdivisionInfo } from '../api/activity-api'
import { pssiOptions } from './segment'

export function SubdivisionFilters({
  people,
  hierarchy = [],
  pssi,
  secondedTo,
  onPssiChange,
  onSecondedToChange,
}: {
  hierarchy?: ConfigOption[]
  people: readonly SubdivisionInfo[]
  pssi: string
  secondedTo: string
  onPssiChange: (value: string) => void
  onSecondedToChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const pssiId = useId()
  const secondedToId = useId()
  const subdivisions = new Set(pssiOptions(people))
  const destinations = new Set(
    people.flatMap((person) => (person.secondedTo ? [person.secondedTo] : [])),
  )
  if (pssi !== 'all') subdivisions.add(pssi)
  if (secondedTo !== 'all') destinations.add(secondedTo)
  const byName = (a: string, b: string) => a.localeCompare(b, 'ru')

  return (
    <>
      <div className="w-full space-y-1.5 sm:w-56">
        <Label htmlFor={pssiId}>{t('accounts.filters.subdivision')}</Label>
        <SearchableSelect
          id={pssiId}
          className="w-full"
          ariaLabel={t('activity.summary.filterPssi')}
          value={pssi}
          onChange={onPssiChange}
          searchPlaceholder={t('activity.summary.searchPssi')}
          options={groupSubdivisionOptions([
            {
              value: 'all',
              label: t('activity.summary.allPssi', { count: people.length }),
            },
            ...[...subdivisions]
              .sort(byName)
              .map((name) => ({ value: name, label: name })),
          ], hierarchy, t('subdivisions.unassigned'))}
        />
      </div>
      <div className="w-full space-y-1.5 sm:w-56">
        <Label htmlFor={secondedToId}>
          {t('secondment.filterDestination')}
        </Label>
        <SearchableSelect
          id={secondedToId}
          className="w-full"
          ariaLabel={t('secondment.filterDestination')}
          value={secondedTo}
          onChange={onSecondedToChange}
          searchPlaceholder={t('secondment.searchDestination')}
          options={groupSubdivisionOptions([
            { value: 'all', label: t('secondment.allDestinations') },
            ...[...destinations]
              .sort(byName)
              .map((name) => ({ value: name, label: name })),
          ], hierarchy, t('subdivisions.unassigned'))}
        />
      </div>
    </>
  )
}
