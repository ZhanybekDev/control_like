import { Suspense, lazy, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Loader2, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button } from '@/shared/ui'
import { docText, textToDoc, useSaveMyKpd, type MyDay } from '@/entities/kpd'

// ProseMirror не должен приезжать тому, кто только смотрит свои дни: он
// грузится, когда форма уже на экране.
const RichTextEditor = lazy(() =>
  import('@/shared/ui/rich-text-editor').then((module) => ({
    default: module.RichTextEditor,
  })),
)

// Зеркало MIN_REPORT_LENGTH на сервере: кнопка гаснет до запроса, но решает
// всё равно он — короткий КПД отклоняется тем же правилом и в Telegram.
const MIN_REPORT_LENGTH = 30

const SERVER_ERROR = 500

/**
 * Написать или поправить свой КПД за день — одна форма на Главной, в «Моём
 * КПД» и в Mini App. Три копии разошлись бы на первой правке правила длины.
 *
 * Черновик живёт внутри и рождается заново вместе с днём: вызывающий ставит
 * `key={day}`, а не синхронизирует поле эффектом.
 */
export function KpdDayForm({
  day,
  saved,
  autoFocus = false,
  onSaved,
  onDirtyChange,
}: {
  /** 'ГГГГ-ММ-ДД'; не задан — сегодняшний, его считает сервер. */
  day?: string
  saved: MyDay
  /** Курсор сразу в поле — там, где форму открыли именно чтобы писать. */
  autoFocus?: boolean
  onSaved?: (day: MyDay) => void
  /** Есть ли несохранённый текст — Mini App закрывается с вопросом, пока он есть. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  // Старые отчёты — обычный текст. Открытый на правку, он становится документом
  // из абзацев: переносить всю базу ради этого незачем, а потерять текст
  // человека нельзя.
  const savedDoc =
    saved.reportFormat === 'doc'
      ? (saved.report ?? '')
      : textToDoc(saved.report ?? '')
  const [draft, setDraft] = useState(savedDoc)
  const save = useSaveMyKpd()

  const tooShort = docText(draft).length < MIN_REPORT_LENGTH
  const unchanged = docText(draft) === docText(savedDoc)
  const dirty = !unchanged

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  // Один путь на любой день: сегодняшний и прошлый пишутся и правятся
  // одинаково, и решать, «создать или обновить», обязан сервер.
  function submit(): void {
    if (tooShort || unchanged || save.isPending) return
    save.mutate({ day, doc: draft }, { onSuccess: onSaved })
  }

  return (
    <div className="space-y-3">
      <Suspense
        fallback={
          <div className="min-h-64 animate-pulse rounded-md border bg-muted/40" />
        }
      >
        <RichTextEditor
          ariaLabel={t('activity.dayReport')}
          value={draft}
          onChange={setDraft}
          autoFocus={autoFocus}
        />
      </Suspense>

      {save.isError && (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {failureText(save.error, t)}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={tooShort || unchanged || save.isPending}>
          {save.isPending && <Loader2 className="size-4 animate-spin" />}
          {t('common.save')}
        </Button>
        {tooShort ? (
          <span className="text-xs text-muted-foreground">
            {t('kpdCard.tooShort', { count: MIN_REPORT_LENGTH })}
          </span>
        ) : unchanged ? (
          <span className="text-xs text-muted-foreground">
            {t('activity.sohraneno')}
          </span>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Что показать вместо сохранения. Отказ, объяснённый сервером («опишите день
 * хотя бы в 30 символах»), — как есть. Ответа не было (обрыв связи, срок
 * вышел) или сервер упал — своими словами: технический текст `fetch` и 500-х
 * человеку ничего не говорит, а двуязычному интерфейсу — ещё и не на том языке.
 */
function failureText(error: Error, t: TFunction): string {
  if (!(error instanceof ApiError)) return t('kpdCard.noAnswer')
  if (error.status >= SERVER_ERROR) return t('kpdCard.serverSilent')
  return error.message
}
