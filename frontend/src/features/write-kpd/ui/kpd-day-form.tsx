import { Suspense, lazy, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, TriangleAlert } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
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

/**
 * Написать или поправить свой КПД за день — одна форма на Главной, в «Моём
 * КПД» и в Mini App. Три копии разошлись бы на первой правке правила длины.
 *
 * Черновик живёт внутри и рождается заново вместе с днём: вызывающий ставит
 * `key={day}`, а не синхронизирует поле эффектом. С `draftKey` он ещё и
 * переживает закрытие: в Mini App набранный на телефоне абзац теряется от
 * свайпа, выгрузки WebView или истёкшей сессии, и восстановить его неоткуда.
 */
export function KpdDayForm({
  day,
  saved,
  autoFocus = false,
  onSaved,
  onDirtyChange,
  draftKey,
}: {
  /** 'ГГГГ-ММ-ДД'; не задан — сегодняшний, его считает сервер. */
  day?: string
  saved: MyDay
  /** Курсор сразу в поле — там, где форму открыли именно чтобы писать. */
  autoFocus?: boolean
  onSaved?: (day: MyDay) => void
  /** Есть ли несохранённый текст — Mini App закрывается с вопросом, пока он есть. */
  onDirtyChange?: (dirty: boolean) => void
  /** Ключ `localStorage` для черновика; не задан — черновик живёт, пока открыта форма. */
  draftKey?: string
}) {
  const { t } = useTranslation()
  // Старые отчёты — обычный текст. Открытый на правку, он становится документом
  // из абзацев: переносить всю базу ради этого незачем, а потерять текст
  // человека нельзя.
  const savedDoc =
    saved.reportFormat === 'doc'
      ? (saved.report ?? '')
      : textToDoc(saved.report ?? '')
  const [draft, setDraft] = useState(() => {
    const kept = draftKey === undefined ? null : readDraft(draftKey)
    // Черновик начат с другой версии — с тех пор КПД сохранили (например, с
    // сайта). Подставить его значило бы затереть сохранённое при «Сохранить».
    return kept !== null &&
      kept.base === docText(savedDoc) &&
      docText(kept.doc) !== kept.base
      ? kept.doc
      : savedDoc
  })
  const save = useSaveMyKpd()

  function edit(next: string): void {
    setDraft(next)
    if (draftKey !== undefined) {
      rememberDraft(draftKey, { base: docText(savedDoc), doc: next })
    }
  }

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
    save.mutate(
      { day, doc: draft },
      {
        onSuccess: (savedDay) => {
          if (draftKey !== undefined) forgetDraft(draftKey)
          onSaved?.(savedDay)
        },
      },
    )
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
          onChange={edit}
          autoFocus={autoFocus}
        />
      </Suspense>

      {save.isError && (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {requestFailureText(save.error, t)}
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

/** Черновик и текст сохранённого КПД, от которого его начали править. */
interface StoredDraft {
  base: string
  doc: string
}

// Черновик — удобство, а не условие работы: приватный режим или запрет на
// хранилище не должны ронять форму, поэтому отказ хранилища гасится молча.

function rememberDraft(key: string, value: StoredDraft): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // См. комментарий выше.
  }
}

function forgetDraft(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // См. комментарий выше.
  }
}

function readDraft(key: string): StoredDraft | null {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    return isStoredDraft(value) ? value : null
  } catch {
    // Хранилище недоступно или запись испорчена — черновика просто нет.
    return null
  }
}

function isStoredDraft(value: unknown): value is StoredDraft {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as StoredDraft).base === 'string' &&
    typeof (value as StoredDraft).doc === 'string'
  )
}
