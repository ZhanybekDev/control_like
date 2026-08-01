import { useRef, useState } from 'react'
import { Loader2, QrCode, TriangleAlert, Upload, X } from 'lucide-react'
import { Button, Input, Label } from '@/shared/ui'
import { ENV } from '@/shared/config'
import {
  useFundSettings,
  useRemoveFundQr,
  useUpdateFundSetting,
  useUploadFundQr,
} from '@/entities/fund'

const MAX_QR_BYTES = 3 * 1024 * 1024

export function FundSettingsEditor() {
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

  const amount = draft ?? (setting ? String(setting.amount) : '')
  const parsed = Number(amount)
  const amountValid = Number.isInteger(parsed) && parsed > 0
  const busy = save.isPending || upload.isPending || remove.isPending
  const error = save.error ?? upload.error ?? remove.error

  function onPickFile(file: File | undefined) {
    setFileError(null)
    if (!file) return
    if (file.size > MAX_QR_BYTES) {
      setFileError('Файл больше 3 МБ')
      return
    }
    upload.mutate(file)
  }

  if (settingsQuery.isPending) {
    return (
      <div className="flex items-center gap-2 py-6 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Загрузка…
      </div>
    )
  }

  if (settingsQuery.isError) {
    return (
      <div className="flex items-center gap-2 py-6 text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        Не удалось загрузить настройки сбора.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Одна сумма и один QR на всех. Рассылка уходит, только когда заданы обе
        величины.
      </p>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Label htmlFor="fund-amount">Сумма взноса</Label>
          <div className="mt-1 flex items-center gap-2">
            <Input
              id="fund-amount"
              inputMode="numeric"
              value={amount}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Сом"
              aria-invalid={amount.length > 0 && !amountValid}
              className="max-w-40"
            />
            <Button
              onClick={() => save.mutate(parsed)}
              disabled={!amountValid || busy}
            >
              {save.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                'Сохранить'
              )}
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {setting?.hasQr ? (
            <>
              <img
                src={`${ENV.apiBaseUrl}/fund/settings/qr`}
                alt="QR для оплаты"
                className="size-16 rounded border object-contain"
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Удалить QR"
                onClick={() => remove.mutate()}
                disabled={busy}
              >
                <X className="size-4" />
              </Button>
            </>
          ) : (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <QrCode className="size-4" /> QR не загружен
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
                ? 'Сначала задайте сумму'
                : 'Загрузить QR для оплаты'
            }
          >
            <Upload className="size-4" />
            {setting?.hasQr ? 'Заменить QR' : 'Загрузить QR'}
          </Button>
        </div>
      </div>

      {setting === null ? (
        <p className="text-xs text-muted-foreground">
          Сбор не настроен — задайте сумму, затем загрузите QR.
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
