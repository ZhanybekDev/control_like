import { useTranslation } from 'react-i18next'
import { formatBirthDate } from '@/shared/lib'
import { isSeconded, type SecondmentFields } from '../lib/secondment'

const asIs = (value: string): string => value

export function SecondmentDetails({
  account,
  showOrigin = false,
  subdivisionLabel = asIs,
}: {
  account: SecondmentFields
  showOrigin?: boolean
  /** Название подразделения на языке сайта (перевод из справочника). */
  subdivisionLabel?: (value: string) => string
}) {
  const { t } = useTranslation()
  const { pssiName, secondedTo, secondedFrom, secondedUntil } = account

  if (!isSeconded(account) || secondedTo == null || secondedFrom == null) {
    return null
  }

  return (
    <div className="space-y-1">
      <p className="break-words font-medium">
        {showOrigin
          ? t('secondment.route', {
              from: pssiName ? subdivisionLabel(pssiName) : pssiName,
              to: subdivisionLabel(secondedTo),
            })
          : subdivisionLabel(secondedTo)}
      </p>
      <p className="text-xs font-normal text-muted-foreground">
        {secondedUntil
          ? t('secondment.period', {
              from: formatBirthDate(secondedFrom),
              until: formatBirthDate(secondedUntil),
            })
          : t('secondment.openPeriod', {
              from: formatBirthDate(secondedFrom),
            })}
      </p>
    </div>
  )
}
