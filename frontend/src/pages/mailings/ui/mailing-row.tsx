import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  Loader2,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Badge, Button, Textarea, TimePicker } from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib/datetime'
import { useHasPermission } from '@/entities/session'
import {
  useCancelMailing,
  useDeleteMailing,
  useResetSchedule,
  useResetTemplate,
  useSaveSchedule,
  useSaveTemplate,
  useSendMailing,
  type Mailing,
  type MailingRow as Row,
  type MailingTemplate,
} from '@/entities/mailing'

const STATUS_LABEL: Record<Mailing['status'], string> = {
  draft: 'mailings.status.draft',
  scheduled: 'mailings.status.scheduled',
  sending: 'mailings.status.sending',
  sent: 'mailings.status.sent',
}

function formatMoment(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

/**
 * Когда уходит письмо — человеческим языком.
 *
 * У прихода и ухода время своё в каждом подразделении, у лайков и комментариев
 * расписания нет вовсе. Промолчать про это значило бы отправить администратора
 * искать настройку, которой в этой строке нет.
 */
function describeWhen(row: Row, t: TFunction): string {
  if (row.trigger === 'shift-schedule') {
    return t('mailings.byShiftSchedule')
  }
  if (row.kind === 'custom') {
    const at = row.custom?.scheduledAt
    return at ? formatMoment(at) : t('mailings.manual')
  }
  return row.schedule
    ? t('mailings.everyDayAt', { time: row.schedule.sendAt })
    : t('mailings.manual')
}

/**
 * Итог отправки своей рассылки.
 *
 * Три числа, а не одно: «письмо ушло», «человеку некуда написать» и «Telegram не
 * принял» — разные беды с разным лечением.
 */
function describeResult(mailing: Mailing, t: TFunction): string {
  if (mailing.audienceCount === 0) return t('mailings.noRecipients')
  const parts = [`отправлено ${mailing.sentCount} из ${mailing.audienceCount}`]
  const noChat = mailing.audienceCount - mailing.reachableCount
  if (noChat > 0) parts.push(`без чата с ботом: ${noChat}`)
  if (mailing.failedCount > 0) parts.push(`не доставлено: ${mailing.failedCount}`)
  return parts.join(', ')
}

/** Один правимый текст письма: сам текст и подсказки по подстановкам. */
function TextEditor({ template }: { template: MailingTemplate }) {
  const { t } = useTranslation()
  const canManage = useHasPermission('mailings.manage')
  const save = useSaveTemplate()
  const reset = useResetTemplate()
  const [draft, setDraft] = useState(template.body)

  const dirty = draft !== template.body
  const error = save.error?.message ?? reset.error?.message ?? null

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{template.name}</span>
        {template.custom ? <Badge variant="outline">{t('mailings.edited')}</Badge> : null}
      </div>
      <p className="text-xs leading-snug text-muted-foreground">{template.hint}</p>

      <Textarea
        aria-label={`Текст: ${template.name}`}
        rows={Math.min(10, template.body.split('\n').length + 2)}
        value={draft}
        disabled={!canManage || save.isPending}
        onChange={(event) => setDraft(event.target.value)}
      />

      {template.placeholders.length > 0 ? (
        <ul className="space-y-1">
          {template.placeholders.map((placeholder) => (
            <li key={placeholder.token} className="text-xs">
              <code className="rounded bg-muted px-1 py-0.5">
                {`{${placeholder.token}}`}
              </code>{' '}
              <span className="text-muted-foreground">{placeholder.hint}</span>
              {placeholder.required ? (
                <span className="text-destructive"> · обязательна</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate({ code: template.code, body: draft })}
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {t('mailings.saveText')}
          </Button>
          {dirty ? (
            <Button size="sm" variant="ghost" onClick={() => setDraft(template.body)}>
              {t('common.cancel')}
            </Button>
          ) : null}
          {template.custom ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={reset.isPending}
              onClick={() => reset.mutate(template.code)}
            >
              <RotateCcw className="size-4" />
              {t('mailings.restoreOriginal')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** Время отправки — у тех рассылок, у которых оно своё. */
function ScheduleEditor({ row }: { row: Row }) {
  const { t } = useTranslation()
  const canManage = useHasPermission('mailings.manage')
  const save = useSaveSchedule()
  const reset = useResetSchedule()
  const schedule = row.schedule
  const [draft, setDraft] = useState(schedule?.sendAt ?? '')

  if (!schedule) return null

  const dirty = draft !== schedule.sendAt
  const error = save.error?.message ?? reset.error?.message ?? null

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium">Во сколько уходит</span>
        <TimePicker
          value={draft}
          ariaLabel={`Время отправки: ${row.name}`}
          onChange={setDraft}
        />
        <span className="text-xs text-muted-foreground">По времени Бишкека</span>
        {schedule.custom ? <Badge variant="outline">Изменено</Badge> : null}
      </div>

      {error ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate({ mailing: schedule.mailing, sendAt: draft })}
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Сохранить время
          </Button>
          {dirty ? (
            <Button size="sm" variant="ghost" onClick={() => setDraft(schedule.sendAt)}>
              {t('common.cancel')}
            </Button>
          ) : null}
          {schedule.custom ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={reset.isPending}
              onClick={() => reset.mutate(schedule.mailing)}
            >
              <RotateCcw className="size-4" />
              Вернуть исходное
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** Кнопки своей рассылки: отправить, изменить, отменить, удалить. */
function CustomActions({
  mailing,
  onEdit,
}: {
  mailing: Mailing
  onEdit: () => void
}) {
  const send = useSendMailing()
  const cancel = useCancelMailing()
  const remove = useDeleteMailing()
  // Текст рассылки человек писал руками, и восстановить его неоткуда —
  // подтверждение спрашивается прямо в строке, без модального окна.
  const [confirming, setConfirming] = useState(false)
  const error =
    send.error?.message ?? cancel.error?.message ?? remove.error?.message ?? null

  if (mailing.status === 'sent') {
    return (
      <p className="text-xs text-muted-foreground">
        Отправленная рассылка остаётся историей и не редактируется.
      </p>
    )
  }

  return (
    <div className="space-y-2">
      {error ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={send.isPending}
          onClick={() => send.mutate(mailing.id)}
        >
          <Send className="size-4" />
          Отправить сейчас
        </Button>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          <Pencil className="size-4" />
          Изменить
        </Button>
        {mailing.status === 'scheduled' ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(mailing.id)}
          >
            <X className="size-4" />
            Отменить
          </Button>
        ) : null}
        {confirming ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={remove.isPending}
              onClick={() => remove.mutate(mailing.id)}
            >
              <Trash2 className="size-4" />
              Точно удалить
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Не удалять
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
            <Trash2 className="size-4" />
            Удалить
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * Одна рассылка в списке.
 *
 * Свёрнутая показывает главное: как называется, кому и когда уходит. Развёрнутая
 * даёт править то, что у этой рассылки вообще правится, — текст и время у
 * встроенной, кнопки действий у своей.
 */
export function MailingRow({
  row,
  audience,
  onEdit,
}: {
  row: Row
  /** Кому уходит — строка собирается на странице, у неё есть названия ролей. */
  audience: string
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const canManage = useHasPermission('mailings.manage')

  return (
    <li className="rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{row.name}</span>
            {row.custom ? (
              <Badge
                variant={row.custom.status === 'sent' ? 'secondary' : 'outline'}
              >
                {t(STATUS_LABEL[row.custom.status])}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            {row.hint}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {audience} · {describeWhen(row, t)}
            {row.custom?.status === 'sent'
              ? ` · ${describeResult(row.custom, t)}`
              : ''}
          </p>
        </div>

        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? 'Свернуть' : 'Настроить'}
        </Button>
      </div>

      {open ? (
        <div className="mt-4 space-y-3">
          {row.kind === 'builtin' ? (
            <>
              <p className="text-xs text-muted-foreground">
                Кому приходит это письмо — галочками «Рассылки» на странице «Роли
                и доступы».
              </p>
              {row.trigger === 'shift-schedule' ? (
                <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  Время этого напоминания — в разделе «Конфигурация», плитка
                  «Графики смен»: там оно своё у каждого подразделения.
                </p>
              ) : null}
              {/* Тот же приём, что у текста: сброс времени пересоздаёт
                  редактор, и в поле оказывается время из каталога. */}
              <ScheduleEditor
                key={`${row.id}:${String(row.schedule?.custom ?? false)}`}
                row={row}
              />
              {row.texts.map((template) => (
                // Ключ по коду И признаку правки: после «Вернуть исходный»
                // редактор пересоздаётся, и черновик начинается с встроенного
                // текста, а не с того, что человек только что просил убрать.
                <TextEditor
                  key={`${template.code}:${String(template.custom)}`}
                  template={template}
                />
              ))}
            </>
          ) : null}

          {row.custom ? (
            <>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {row.custom.body}
              </p>
              {canManage ? (
                <CustomActions mailing={row.custom} onEdit={onEdit} />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
