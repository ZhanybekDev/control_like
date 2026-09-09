import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  CheckCircle2,
  Loader2,
  NotebookPen,
  PenLine,
  TriangleAlert,
} from 'lucide-react'
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/shared/ui'
import { ReportBody } from '@/shared/ui'
import { useMyKpdToday } from '@/entities/kpd'

/**
 * Свой КПД за сегодня на Главной.
 *
 * Карточка показывает состояние и ведёт туда, где пишут: сам редактор живёт в
 * разделе «КПД», где рядом лежат прошлые дни и видно, какие из них пустые.
 * Держать полноценный редактор на посадочной странице незачем — отчёт пишут раз
 * в день, а Главную открывают постоянно.
 */
export function KpdCard() {
  const { t } = useTranslation()
  const today = useMyKpdToday()
  const failure = today.error
  // Не булев флаг, а сам текст: TypeScript не сужает `report` по отдельной
  // переменной, а разыменовывать его ниже приходится дважды.
  const written = today.data?.report ?? null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <NotebookPen className="size-4" />
          {t('kpdCard.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {today.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('common.loading')}
          </p>
        ) : null}

        {failure ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {failure.message}
          </p>
        ) : null}

        {today.data && written === null ? (
          <>
            <p className="text-sm text-muted-foreground">{t('kpdCard.hint')}</p>
            <WriteKpdLink label={t('kpdCard.write')} />
          </>
        ) : null}

        {today.data && written !== null ? (
          <>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-primary" />
              {t('kpdCard.done')}
            </p>
            {/* Свой текст под рукой: перечитать написанное — обычное дело, а
                ради этого открывать раздел незачем. */}
            <div className="rounded-lg bg-muted/40 px-3 py-2">
              <ReportBody
                report={written}
                format={today.data.reportFormat}
                className="line-clamp-4 text-sm break-words"
              />
            </div>
            <WriteKpdLink label={t('kpdCard.edit')} />
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}

/**
 * Написание КПД живёт в разделе — карточка только ведёт туда.
 *
 * Вкладка указана явно: у того, кто видит чужие отчёты, раздел открывается на
 * общей ленте, и без `?tab=mine` кнопка приводила бы его туда, где своего
 * отчёта написать нельзя.
 */
function WriteKpdLink({ label }: { label: string }) {
  return (
    <Button asChild className="w-full">
      <Link to="/activity?tab=mine">
        <PenLine className="size-4" />
        {label}
      </Link>
    </Button>
  )
}
