import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, Save, TriangleAlert } from 'lucide-react'
import { Button, Label, PasswordInput } from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import {
  useInstagramGraphStatus,
  useUpdateInstagramGraphToken,
  type InstagramGraphStatus,
} from '@/entities/instagram'

// Границы — как у бэкенда (UpdateGraphTokenDto): кнопка не отправляет то, что
// сервер всё равно отклонит.
const MIN_TOKEN_LENGTH = 20
const MAX_TOKEN_LENGTH = 1000

function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function GraphStatus({ status }: { status: InstagramGraphStatus }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()

  if (!status.configured) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('instagram.graphNotConfigured')}
      </p>
    )
  }

  return (
    <div className="space-y-1.5 text-sm">
      {status.username ? (
        <p className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
          <Check className="size-4" />
          {t('instagram.graphAccount', { username: status.username })}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {status.tokenExpiresAt
          ? t('instagram.graphExpiresAt', {
              date: formatDateTime(status.tokenExpiresAt, locale),
            })
          : t('instagram.graphExpiryUnknown')}
      </p>
      <p className="text-muted-foreground">
        {status.lastSyncAt
          ? t('instagram.graphLastSync', {
              date: formatDateTime(status.lastSyncAt, locale),
            })
          : t('instagram.graphNeverSynced')}
      </p>
      {status.refreshError ? (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span className="break-words">
            {t('instagram.graphRefreshError', { error: status.refreshError })}
          </span>
        </p>
      ) : null}
      {status.lastError ? (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span className="break-words">
            {t('instagram.graphLastError', { error: status.lastError })}
          </span>
        </p>
      ) : null}
    </div>
  )
}

// Подключение официального Instagram API: статус токена и поле, куда
// администратор вставляет токен из App Dashboard. Сохранённый токен в браузер
// не возвращается — поле всегда пустое и только заменяет его.
export function InstagramGraphForm({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation()
  const status = useInstagramGraphStatus(enabled)
  const update = useUpdateInstagramGraphToken()
  const [token, setToken] = useState('')

  if (status.isPending) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (status.isError) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {status.error.message}
      </p>
    )
  }

  const trimmed = token.trim()
  const valid =
    trimmed.length >= MIN_TOKEN_LENGTH && trimmed.length <= MAX_TOKEN_LENGTH

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    update.mutate(trimmed, { onSuccess: () => setToken('') })
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {t('instagram.graphDescription')}
      </p>

      <GraphStatus status={status.data} />

      <form onSubmit={onSubmit} className="space-y-3 border-t border-border/70 pt-4">
        <div className="space-y-1.5">
          <Label htmlFor="ig-graph-token">{t('instagram.graphTokenLabel')}</Label>
          <PasswordInput
            id="ig-graph-token"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(event) => {
              setToken(event.target.value)
              if (update.isSuccess || update.isError) update.reset()
            }}
            placeholder={t('instagram.graphTokenPlaceholder')}
          />
          <p className="text-xs text-muted-foreground">
            {t('instagram.graphTokenHint')}
          </p>
        </div>

        {update.isError ? (
          <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span className="break-words">{update.error.message}</span>
          </p>
        ) : null}
        {update.isSuccess ? (
          <p className="inline-flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
            <Check className="size-4" />
            {t('instagram.graphSaved')}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" disabled={!valid || update.isPending}>
            {update.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            {t('common.save')}
          </Button>
        </div>
      </form>
    </div>
  )
}
