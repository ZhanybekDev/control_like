import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Loader2, QrCode, Send, TriangleAlert, Upload, X } from 'lucide-react'
import { Button, ImageZoom, Input, Label } from '@/shared/ui'
import { ENV } from '@/shared/config'
import {
  useFundSettings,
  useRemoveFundQr,
  useSendFundNotification,
  useUpdateFundSetting,
  useUploadFundQr,
  type FundNotifyOutcome,
} from '@/entities/fund'

const MAX_QR_BYTES = 3 * 1024 * 1024

// Текст итога рассылки. `not-configured` и `telegram-disabled` кнопка не должна
// вызывать — она недоступна без суммы и QR, — но сервер их различает, и молча
// показать «отправлено» вместо настоящей причины было бы обманом.
function outcomeText(outcome: FundNotifyOutcome, t: TFunction): string {
  switch (outcome.status) {
    case 'sent':
      return outcome.failed > 0
        ? t('fund.settings.sentWithFailures', {
            recipients: outcome.recipients,
            failed: outcome.failed,
          })
        : t('fund.settings.sent', { recipients: outcome.recipients })
    case 'nobody-to-notify':
      return t('fund.settings.everyonePaid')
    case 'not-configured':
      return t('fund.settings.needAmountAndQr')
    case 'telegram-disabled':
      return t('fund.settings.telegramDisabled')
  }
}

// «Никому не ушло» бывает и нормальным исходом: если все скинулись, отправлять
// действительно некому. Красным подсвечиваются только настоящие неполадки.
function outcomeIsProblem(outcome: FundNotifyOutcome): boolean {
  return outcome.status === 'sent'
    ? outcome.failed > 0
    : outcome.status !== 'nobody-to-notify'
}

export function FundSettingsEditor() {
  const { t } = useTranslation()
  const settingsQuery = useFundSettings()
  const setting = settingsQuery.data ?? null

  // Пока пользователь не притронулся к полю, оно показывает серверное
  // значение; после первой правки владельцем становится черновик. Так поле
  // заполняется без useEffect с setState — тот дал бы каскадный рендер.
  const [draft, setDraft] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const save = useUpdateFundSetting()
  const upload = useUploadFundQr()
  const remove = useRemoveFundQr()
  const notify = useSendFundNotification()

  const amount = draft ?? (setting ? String(setting.amount) : '')
  const parsed = Number(amount)
  const amountValid = Number.isInteger(parsed) && parsed > 0
  const busy =
    save.isPending || upload.isPending || remove.isPending || notify.isPending
  const error = save.error ?? upload.error ?? remove.error ?? notify.error

  // Рассылка берёт сумму с сервера, а поле показывает черновик, — поэтому
  // несохранённая правка блокирует отправку. Иначе набранные 500 остались бы на
  // экране, а сотрудникам ушли бы сохранённые 300, и заметить это было бы уже
  // не по чему: сообщения доставлены.
  // Сравнение числом, а не строкой: набранное «0500» это та же сохранённая
  // сумма, и строковое сравнение заблокировало бы кнопку навсегда.
  const amountDirty =
    draft !== null && setting !== null && parsed !== setting.amount
  const canNotify = setting !== null && setting.hasQr && !amountDirty

  function onPickFile(file: File | undefined) {
    setFileError(null)
    notify.reset()
    if (!file) return
    if (file.size > MAX_QR_BYTES) {
      setFileError(t('fund.settings.fileTooBig'))
      return
    }
    upload.mutate(file)
  }

  function onNotify() {
    // Сообщение уходит живым людям, поэтому нажатие подтверждается. Тот же
    // window.confirm, что и у удаления аккаунта, — своего диалога в дизайн-
    // системе нет, а заводить его ради одной кнопки незачем.
    const confirmed = window.confirm(
      t('fund.settings.announceConfirm'),
    )
    if (!confirmed) return
    notify.mutate()
  }

  if (settingsQuery.isPending) {
    return (
      <div className="flex items-center gap-2 py-6 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
      </div>
    )
  }

  if (settingsQuery.isError) {
    return (
      <div className="flex items-center gap-2 py-6 text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {t('fund.neUdalosZagruzitNastroyki')}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t('fund.odnaSummaIOdin')}
      </p>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Label htmlFor="fund-amount">{t('fund.summaVznosa')}</Label>
          <div className="mt-1 flex items-center gap-2">
            <Input
              id="fund-amount"
              inputMode="numeric"
              value={amount}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={t('fund.settings.som')}
              aria-invalid={amount.length > 0 && !amountValid}
              className="max-w-40"
            />
            <Button
              onClick={() => {
                notify.reset()
                save.mutate(parsed)
              }}
              disabled={!amountValid || busy}
            >
              {save.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                t('common.save')
              )}
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {setting?.hasQr ? (
            <>
              {/* QR разглядывают глазами и наводят на него камеру: в
                  шестнадцати пикселях высоты он нечитаем ни тем, ни другим. */}
              <ImageZoom
                src={`${ENV.apiBaseUrl}/fund/settings/qr`}
                label={t('fund.settings.qrAlt')}
              >
                <img
                  src={`${ENV.apiBaseUrl}/fund/settings/qr`}
                  alt=""
                  aria-hidden
                  className="size-16 rounded border object-contain"
                />
              </ImageZoom>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('fund.settings.deleteQr')}
                onClick={() => {
                  notify.reset()
                  remove.mutate()
                }}
                disabled={busy}
              >
                <X className="size-4" />
              </Button>
            </>
          ) : (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <QrCode className="size-4" /> {t('fund.qrNeZagruzhen')}
            </span>
          )}

          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => onPickFile(event.target.files?.[0])}
          />
          <Button
            variant="outline"
            onClick={() => fileInput.current?.click()}
            disabled={setting === null || busy}
            title={
              setting === null
                ? t('fund.settings.setAmountFirst')
                : t('fund.settings.uploadQrHint')
            }
          >
            <Upload className="size-4" />
            {setting?.hasQr ? t('fund.settings.replaceQr') : t('fund.settings.uploadQr')}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={onNotify}
          disabled={!canNotify || busy}
          title={
            amountDirty
              ? t('fund.settings.saveAmountFirst')
              : canNotify
                ? t('fund.settings.announceHint')
                : t('fund.settings.needAmountAndQrShort')
          }
        >
          {notify.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Send className="size-4" />
          )}
          {t('fund.sendAnnouncement')}
        </Button>

        {notify.data ? (
          <span
            className={
              outcomeIsProblem(notify.data)
                ? 'text-sm text-destructive'
                : 'text-sm text-muted-foreground'
            }
          >
            {outcomeText(notify.data, t)}
          </span>
        ) : null}
      </div>

      {setting === null ? (
        <p className="text-xs text-muted-foreground">
          {t('fund.sborNeNastroenZadayte')}
        </p>
      ) : null}

      {fileError ? <p className="text-xs text-destructive">{fileError}</p> : null}
      {error ? (
        <p className="flex items-center gap-1.5 text-xs text-destructive">
          <TriangleAlert className="size-3.5 shrink-0" />
          {error.message}
        </p>
      ) : null}
    </div>
  )
}
