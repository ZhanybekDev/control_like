import { useMemo, useRef, useState } from 'react'
import { Loader2, QrCode, TriangleAlert, Upload, X } from 'lucide-react'
import { Button, Input, Label } from '@/shared/ui'
import { ENV } from '@/shared/config'
import { useAccounts } from '@/entities/account'
import { useConfigOptions } from '@/entities/config-option'
import {
  useFundSettings,
  useRemoveFundQr,
  useUpdateFundSetting,
  useUploadFundQr,
  type FundSetting,
} from '@/entities/fund'

const MAX_QR_BYTES = 3 * 1024 * 1024

// Подразделения берутся из ФАКТИЧЕСКИХ значений у активных сотрудников,
// объединённых со справочником. Только справочник брать нельзя: `config_option`
// это picklist, а не foreign key, и аккаунты переживают любые правки списка —
// на реальных данных половина сотрудников оказывалась вне справочника, и их
// подразделения не появились бы здесь вовсе.
function useUnitNames(): string[] {
  const { data: accounts } = useAccounts()
  const { data: options } = useConfigOptions()

  return useMemo(() => {
    const names = new Set<string>()
    for (const account of accounts ?? []) {
      if (account.isActive) names.add(account.pssiName)
    }
    for (const option of options ?? []) {
      if (option.category === 'subdivision') names.add(option.value)
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'ru'))
  }, [accounts, options])
}

function UnitRow({
  pssiName,
  setting,
}: {
  pssiName: string
  setting: FundSetting | undefined
}) {
  const [amount, setAmount] = useState(String(setting?.amount ?? ''))
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const save = useUpdateFundSetting()
  const upload = useUploadFundQr()
  const remove = useRemoveFundQr()

  const parsed = Number(amount)
  const amountValid = Number.isInteger(parsed) && parsed > 0
  const busy = save.isPending || upload.isPending || remove.isPending

  function onPickFile(file: File | undefined) {
    setFileError(null)
    if (!file) return
    if (file.size > MAX_QR_BYTES) {
      setFileError('Файл больше 3 МБ')
      return
    }
    upload.mutate({ pssiName, file })
  }

  const error = save.error ?? upload.error ?? remove.error

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <Label htmlFor={`amount-${pssiName}`}>{pssiName}</Label>
          <div className="mt-1 flex items-center gap-2">
            <Input
              id={`amount-${pssiName}`}
              inputMode="numeric"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="Сумма, сом"
              aria-invalid={amount.length > 0 && !amountValid}
              className="max-w-40"
            />
            <Button
              onClick={() => save.mutate({ pssiName, amount: parsed })}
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
                src={`${ENV.apiBaseUrl}/fund/settings/${encodeURIComponent(pssiName)}/qr`}
                alt={`QR для ${pssiName}`}
                className="size-12 rounded border object-contain"
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Удалить QR для ${pssiName}`}
                onClick={() => remove.mutate(pssiName)}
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
            disabled={setting === undefined || busy}
            title={
              setting === undefined
                ? 'Сначала задайте сумму'
                : 'Загрузить QR для оплаты'
            }
          >
            <Upload className="size-4" />
            {setting?.hasQr ? 'Заменить QR' : 'Загрузить QR'}
          </Button>
        </div>
      </div>

      {setting === undefined ? (
        <p className="text-xs text-muted-foreground">
          Сбор не настроен — задайте сумму, затем загрузите QR.
        </p>
      ) : null}

      {fileError ? (
        <p className="text-xs text-destructive">{fileError}</p>
      ) : null}
      {error ? (
        <p className="flex items-center gap-1.5 text-xs text-destructive">
          <TriangleAlert className="size-3.5 shrink-0" />
          {error.message}
        </p>
      ) : null}
    </div>
  )
}

export function FundSettingsEditor() {
  const units = useUnitNames()
  const settingsQuery = useFundSettings()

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

  const byUnit = new Map(
    settingsQuery.data.map((setting) => [setting.pssiName, setting]),
  )

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Сумма и QR задаются отдельно для каждого подразделения. Рассылка уходит
        только тем ПССИ, у которых заданы обе величины.
      </p>
      {units.length === 0 ? (
        <p className="text-sm text-muted-foreground">Подразделений пока нет.</p>
      ) : (
        units.map((pssiName) => (
          <UnitRow
            key={pssiName}
            pssiName={pssiName}
            setting={byUnit.get(pssiName)}
          />
        ))
      )}
    </div>
  )
}
