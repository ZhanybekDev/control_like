import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useIntlLocale } from '@/shared/i18n'
import { Button } from '@/shared/ui'
import { useCabinetAudit, cabinetLabel } from '@/entities/cabinet'

export function CabinetAudit() {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const [open, setOpen] = useState(false)
  const audit = useCabinetAudit(open)
  return (
    <div className="space-y-2 border-t pt-3">
      <Button variant="ghost" size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        {t('cabinets.audit.title')}
      </Button>
      {open && (
        <>
          {audit.isLoading && (
            <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
          )}
          {audit.isError && (
            <p role="alert" className="text-sm text-destructive">
              {audit.error.message}
            </p>
          )}
          <ol className="max-h-72 space-y-3 overflow-y-auto text-xs">
            {audit.data?.pages.flat().map((entry) => (
              <li key={entry.id} className="rounded-md bg-muted/40 p-2">
                <p className="font-medium">
                  {t(`cabinets.audit.${entry.kind}`)}:{' '}
                  {entry.subject.number ??
                    entry.subject.fullName ??
                    entry.subject.username ??
                    entry.subject.id}
                </p>
                <p>
                  {entry.oldCabinet ? cabinetLabel(t, entry.oldCabinet) : t('cabinets.parentNone')}{' '}
                  →{' '}
                  {entry.newCabinet ? cabinetLabel(t, entry.newCabinet) : t('cabinets.parentNone')}
                </p>
                <p className="text-muted-foreground">
                  {entry.actorLogin} · {new Date(entry.changedAt).toLocaleString(locale)}
                </p>
              </li>
            ))}
          </ol>
          {audit.data?.pages[0].length === 0 && (
            <p className="text-sm text-muted-foreground">{t('cabinets.audit.empty')}</p>
          )}
          {audit.hasNextPage && (
            <Button
              size="sm"
              variant="outline"
              disabled={audit.isFetchingNextPage}
              onClick={() => void audit.fetchNextPage()}
            >
              {t('cabinets.audit.more')}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
