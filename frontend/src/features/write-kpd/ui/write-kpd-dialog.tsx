import { Suspense, lazy, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { docText, textToDoc, useSaveMyKpd, type MyDay } from '@/entities/kpd'

// ProseMirror не должен приезжать на Главную тому, кто её просто открыл: он
// грузится в момент, когда диалог уже раскрыт.
const RichTextEditor = lazy(() =>
  import('@/shared/ui/rich-text-editor').then((module) => ({
    default: module.RichTextEditor,
  })),
)

// Зеркало MIN_REPORT_LENGTH на сервере: кнопка гаснет до запроса, но решает
// всё равно он — короткий КПД отклоняется тем же правилом и в Telegram.
const MIN_REPORT_LENGTH = 30

/**
 * Написать или поправить свой КПД, не уходя со страницы.
 *
 * Раньше кнопка на Главной вела в раздел, и до поля человек добирался через
 * переход, загрузку списка дней и выбор сегодняшнего — четыре шага ради одного
 * абзаца, который он уже держал в голове.
 *
 * Форма внутри создаётся только при открытии: иначе черновик пережил бы отмену,
 * и в следующий раз человек увидел бы в поле текст, от которого только что
 * отказался.
 *
 * `trigger` принимается элементом, а не собирается здесь: `DialogTrigger asChild`
 * передаёт в него обработчик и ref, и компонент-обёртка, не пробрасывающая
 * props, молча оставила бы кнопку неработающей.
 */
export function WriteKpdDialog({
  today,
  trigger,
}: {
  today: MyDay
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {today.report === null ? t('kpdCard.write') : t('kpdCard.edit')}
          </DialogTitle>
          <DialogDescription>{t('kpdCard.dialogHint')}</DialogDescription>
        </DialogHeader>
        {open ? (
          <KpdForm today={today} onSaved={() => setOpen(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function KpdForm({ today, onSaved }: { today: MyDay; onSaved: () => void }) {
  const { t } = useTranslation()
  // Старые отчёты — обычный текст. Открытый на правку, он становится документом
  // из абзацев: переносить всю базу ради этого незачем, а потерять текст
  // человека нельзя.
  const saved =
    today.reportFormat === 'doc'
      ? (today.report ?? '')
      : textToDoc(today.report ?? '')
  const [draft, setDraft] = useState(saved)
  const save = useSaveMyKpd()

  const tooShort = docText(draft).length < MIN_REPORT_LENGTH
  const unchanged = docText(draft) === docText(saved)

  return (
    <div className="space-y-3">
      <Suspense
        fallback={
          <div className="min-h-64 animate-pulse rounded-md border bg-muted/40" />
        }
      >
        {/* Курсор сразу в поле: человек нажал «Написать КПД», чтобы писать. */}
        <RichTextEditor
          ariaLabel={t('activity.dayReport')}
          value={draft}
          onChange={setDraft}
          autoFocus
        />
      </Suspense>

      {save.isError && (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {save.error.message}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button
          onClick={() => save.mutate({ doc: draft }, { onSuccess: onSaved })}
          disabled={tooShort || unchanged || save.isPending}
        >
          {save.isPending && <Loader2 className="size-4 animate-spin" />}
          {t('common.save')}
        </Button>
        {tooShort ? (
          <span className="text-xs text-muted-foreground">
            {t('kpdCard.tooShort', { count: MIN_REPORT_LENGTH })}
          </span>
        ) : null}
      </div>
    </div>
  )
}
