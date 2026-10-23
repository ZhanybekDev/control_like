import { useTranslation } from 'react-i18next'
import { formatBirthDate } from '@/shared/lib'
import { isSeconded, type SecondmentFields } from '../lib/secondment'

export function SecondmentDetails({
  account,
  showOrigin = false,
}: {
  account: SecondmentFields
  showOrigin?: boolean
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
          ? t('secondment.route', { from: pssiName, to: secondedTo })
          : secondedTo}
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
