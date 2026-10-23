import { useTranslation } from 'react-i18next'
import type { SubdivisionInfo } from '../api/activity-api'
import { homeSubdivisionOf } from './segment'

export function KpdSubdivision({ person }: { person: SubdivisionInfo }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5 whitespace-normal">
      <span>{homeSubdivisionOf(person)}</span>
      {person.secondedTo ? (
        <span className="font-medium text-foreground">
          {t('secondment.secondedTo')}: {person.secondedTo}
        </span>
      ) : null}
    </span>
  )
}
