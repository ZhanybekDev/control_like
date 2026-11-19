import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Video,
} from 'lucide-react'
import {
  noticesApi,
  useAckNotice,
  useDismissPending,
  usePendingNotices,
  type PendingNotice,
} from '@/entities/mandatory-notice'
import { useCurrentUser } from '@/entities/session'
import { cn } from '@/shared/lib'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  WhatsAppIcon,
} from '@/shared/ui'
import {
  isWhatsappGroupInvite,
  isWhatsappUrl,
  splitByLinkLabel,
  splitByPhone,
  whatsappNumber,
  type TextPart,
} from '../lib/whatsapp'
import { draftProblems, hasChanges, useRosterDraft } from '../model/roster-draft'
import { useRosterExport } from '../model/use-roster-export'
import { PssiRoster } from './pssi-roster'

/**
 * Обязательное уведомление при входе: модальное окно, которое закрывается
 * только кнопкой «Сделал» — ни крестика, ни Escape, ни клика мимо. Несколько
 * непринятых — по одному, старые первыми.
 *
 * Ссылка открывается в новой вкладке: само окно остаётся, и после перехода
 * человек возвращается нажать «Сделал». Ссылка на чат WhatsApp (`wa.me/…`)
 * встроена прямо в текст: номер в тексте становится ссылкой со значком.
 *
 * Приглашение в группу WhatsApp (`chat.whatsapp.com/…`): вместо «Открыть
 * ссылку» и «Сделал» — одна кнопка «Перейти в группу WhatsApp». Группа
 * открывается в новой вкладке (на телефоне — в приложении), переход
 * засчитывается как «Сделал», окно закрывается.
 *
 * Zoom-встреча: вместо «Сделал» — кнопка «Войти в Zoom», ведущая через сайт
 * на личную ссылку (в Zoom человек входит под названием подразделения).
 * После перехода окно закрывается.
 *
 * Сверка состава ПССИ: под текстом — сотрудники ПССИ получателя вместе с
 * командированными; старший правит список прямо в окне (`PssiRoster`) и
 * нажимает «Готово»: исправленный список скачивается в Word, правки в JSON
 * уходят на сервер, ответ — «расхождения». Без правок та же кнопка
 * просит подтвердить, что список верный или свой уже отправлен вручную
 * (ответ «верно»: свой файл ответственный и так получит в WhatsApp).
 * Ссылка WhatsApp ничего не отвечает.
 *
 * Язык переключается прямо в окне (`languageSwitcher` — из слоя `app`):
 * шапка сайта под окном недоступна. Кыргызский текст показывается, если задан.
 *
 * Пока не сменён пароль по умолчанию, окна нет: сначала обязательная смена
 * пароля (`AccountSetupDialog`), два запертых окна друг на друге не нужны.
 */
export function MandatoryNoticeGate({
  languageSwitcher,
}: {
  languageSwitcher: ReactNode
}) {
  const { data: user } = useCurrentUser()
  const { data: pending } = usePendingNotices()
  const notice = pending?.[0]

  if (notice === undefined || user?.mustChangePassword) return null
  return (
    <NoticeDialog
      key={notice.id}
      notice={notice}
      languageSwitcher={languageSwitcher}
    />
  )
}

function NoticeDialog({
  notice,
  languageSwitcher,
}: {
  notice: PendingNotice
  languageSwitcher: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const ack = useAckNotice()
  const dismiss = useDismissPending()
  const [confirming, setConfirming] = useState(false)
  const editor = useRosterDraft()
  const edited = hasChanges(editor.draft)
  const exportRoster = useRosterExport(notice.id, notice.pssiName, notice.roster)
  const [showEmpty, setShowEmpty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const problems = draftProblems(notice.roster ?? [], editor.draft)

  // «Готово» с правками: Word скачивается, правки уходят на сервер, ответ —
  // «расхождения». Ответ уходит, только когда правки дошли.
  const submitChanges = async (): Promise<void> => {
    if (problems.incomplete) {
      setShowEmpty(true)
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      await exportRoster(editor.draft)
      ack.mutate({ id: notice.id, answer: 'mismatch' })
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSubmitting(false)
    }
  }

  const isZoom = notice.kind === 'zoom'
  const isKy = i18n.language.startsWith('ky')
  const title = isKy && notice.titleKy !== null ? notice.titleKy : notice.title
  const body = isKy && notice.bodyKy !== null ? notice.bodyKy : notice.body
  const whatsappDigits =
    !isZoom && notice.linkUrl !== null ? whatsappNumber(notice.linkUrl) : null
  // Ссылка встроена в текст подписью `[…]` — отдельная кнопка не нужна.
  const linkInText = splitByLinkLabel(body).some((part) => part.kind === 'label')
  const groupInvite =
    !isZoom && !notice.pssiRoster && notice.linkUrl !== null &&
    isWhatsappGroupInvite(notice.linkUrl)
      ? notice.linkUrl
      : null
  const whatsapp =
    whatsappDigits === null || notice.linkUrl === null
      ? null
      : { href: notice.linkUrl, digits: whatsappDigits }

  return (
    <Dialog open>
      <DialogContent
        hideClose
        className={notice.pssiRoster ? 'sm:max-w-xl' : undefined}
        // Подзаголовок есть только у Zoom (время начала); что делать — в тексте.
        {...(isZoom && notice.startsAt !== null ? {} : { 'aria-describedby': undefined })}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <div className="flex items-start justify-between gap-2">
            <DialogTitle className="flex min-w-0 items-start gap-2 pt-1">
              {isZoom ? (
                <Video className="mt-0.5 size-5 shrink-0 text-primary" />
              ) : (
                <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
              )}
              <span className="break-words">{title}</span>
            </DialogTitle>
            <div className="shrink-0">{languageSwitcher}</div>
          </div>
          {isZoom && notice.startsAt !== null ? (
            <DialogDescription>
              {t('notices.gate.startsAt', {
                time: new Date(notice.startsAt).toLocaleTimeString(i18n.language, {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        {body !== '' || whatsapp !== null ? (
          <NoticeText
            body={body}
            whatsapp={whatsapp}
            linkUrl={isZoom ? null : notice.linkUrl}
            compact={notice.pssiRoster}
          />
        ) : null}
        {notice.pssiRoster ? (
          <PssiRoster
            pssiName={notice.pssiName}
            roster={notice.roster}
            editor={editor}
            showEmpty={showEmpty}
          />
        ) : null}
        {isZoom ? (
          <Button asChild className="w-full">
            <a
              href={noticesApi.zoomJoinUrl(notice.id)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => dismiss(notice.id)}
            >
              <Video />
              {t('notices.gate.joinZoom')}
            </a>
          </Button>
        ) : null}
        {!isZoom &&
        groupInvite === null &&
        notice.linkUrl !== null &&
        whatsapp === null &&
        !linkInText ? (
          <Button asChild variant="outline" className="w-full">
            <a
              href={notice.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {notice.pssiRoster ? <AlertTriangle /> : <ExternalLink />}
              {notice.pssiRoster
                ? t('notices.gate.sendCorrections')
                : t('notices.gate.openLink')}
            </a>
          </Button>
        ) : null}
        {!isZoom && ack.error ? (
          <p role="alert" className="text-sm text-destructive">
            {ack.error.message}
          </p>
        ) : null}
        {notice.pssiRoster && edited ? (
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {t('notices.roster.changedHint')}
          </p>
        ) : null}
        {submitError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        ) : null}
        {notice.pssiRoster ? (
          <Button
            className="w-full"
            disabled={ack.isPending || submitting || (edited && problems.invalid)}
            aria-busy={ack.isPending || submitting}
            // С правками — Word и правки на сервер; без правок — спросить, верен ли список.
            onClick={() => (edited ? void submitChanges() : setConfirming(true))}
          >
            {ack.isPending || submitting ? (
              <Loader2 className="animate-spin" />
            ) : (
              <CheckCircle2 />
            )}
            {t('notices.gate.sentCorrections')}
          </Button>
        ) : groupInvite !== null ? (
          <Button asChild className="w-full">
            <a
              href={groupInvite}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={ack.isPending}
              onClick={() => {
                if (!ack.isPending) ack.mutate({ id: notice.id })
              }}
            >
              {ack.isPending ? <Loader2 className="animate-spin" /> : <WhatsAppIcon />}
              {t('notices.gate.joinGroup')}
            </a>
          </Button>
        ) : !isZoom ? (
          <Button
            className="w-full"
            disabled={ack.isPending}
            onClick={() => ack.mutate({ id: notice.id })}
          >
            {ack.isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <CheckCircle2 />
            )}
            {t('notices.gate.done')}
          </Button>
        ) : null}
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('notices.gate.confirmTitle')}</AlertDialogTitle>
              <AlertDialogDescription>
                {t('notices.gate.confirmDescription')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {ack.error ? (
              <p role="alert" className="text-sm text-destructive">
                {ack.error.message}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={ack.isPending}>
                {t('common.cancel')}
              </AlertDialogCancel>
              <Button
                disabled={ack.isPending}
                aria-busy={ack.isPending}
                onClick={() =>
                  ack.mutate({ id: notice.id, answer: 'confirmed' })
                }
              >
                {ack.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <CheckCircle2 />
                )}
                {t('notices.gate.confirmAction')}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Текст уведомления. Ссылка на чат WhatsApp встраивается в сам текст: каждое
 * упоминание номера — ссылка со значком; если номера в тексте нет — ссылка
 * отдельной строкой под ним.
 */
function NoticeText({
  body,
  whatsapp,
  linkUrl,
  compact,
}: {
  body: string
  whatsapp: { href: string; digits: string } | null
  /** Ссылка уведомления: ею становятся `[подписи]` в тексте. */
  linkUrl: string | null
  compact: boolean
}) {
  const labelled = linkUrl === null ? [{ kind: 'text' as const, text: body }] : splitByLinkLabel(body)
  const parts: TextPart[] =
    whatsapp === null
      ? labelled
      : labelled.flatMap((part) =>
          part.kind === 'text' ? splitByPhone(part.text, whatsapp.digits) : [part],
        )
  const phoneLinked = parts.some((part) => part.kind === 'phone')

  return (
    <div
      className={
        compact
          ? 'max-h-[25vh] space-y-2 overflow-y-auto text-sm'
          : 'max-h-[50vh] space-y-2 overflow-y-auto text-sm'
      }
    >
      {body !== '' ? (
        <p className="whitespace-pre-wrap break-words">
          {parts.map((part, index) =>
            part.kind === 'phone' && whatsapp !== null ? (
              <InlineLink key={index} href={whatsapp.href} text={part.text} nowrap />
            ) : part.kind === 'label' && linkUrl !== null ? (
              <InlineLink key={index} href={linkUrl} text={part.text} />
            ) : (
              part.text
            ),
          )}
        </p>
      ) : null}
      {whatsapp !== null && !phoneLinked ? (
        <p>
          <InlineLink href={whatsapp.href} text={`+${whatsapp.digits}`} nowrap />
        </p>
      ) : null}
    </div>
  )
}

/** Ссылка прямо в тексте; у ссылок WhatsApp — значок WhatsApp. */
function InlineLink({
  href,
  text,
  nowrap = false,
}: {
  href: string
  text: string
  /** Номер телефона не рвётся по строкам; длинная подпись переносится. */
  nowrap?: boolean
}) {
  const { t } = useTranslation()
  const whatsapp = isWhatsappUrl(href)
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={whatsapp ? t('notices.gate.whatsapp', { phone: text }) : undefined}
      // inline-block: значок и подпись переносятся целиком, а рвутся внутри,
      // только если не помещаются в строку даже одни.
      className={cn(
        'inline-block max-w-full font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300',
        nowrap && 'whitespace-nowrap',
      )}
    >
      {whatsapp ? (
        <WhatsAppIcon className="mr-1 inline align-[-0.125em] text-[#25D366]" />
      ) : null}
      {text}
    </a>
  )
}
