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
import { WriteKpdDialog } from '@/features/write-kpd'

/**
 * Свой КПД за сегодня на Главной.
 *
 * Пишут прямо отсюда, в диалоге: раньше кнопка вела в раздел, и до поля человек
 * добирался переходом, загрузкой списка дней и выбором сегодняшнего — четыре
 * шага ради одного абзаца. Сам редактор в карточку не встроен: он приезжает
 * отдельным куском кода и только когда диалог открыли, а Главную открывают
 * постоянно.
 *
 * Прошлые дни остались в разделе «КПД» — здесь только сегодняшний.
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
            <WriteKpdDialog
              today={today.data}
              trigger={
                <Button className="w-full">
                  <PenLine className="size-4" />
                  {t('kpdCard.write')}
                </Button>
              }
            />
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
            <WriteKpdDialog
              today={today.data}
              trigger={
                <Button className="w-full">
                  <PenLine className="size-4" />
                  {t('kpdCard.edit')}
                </Button>
              }
            />
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
