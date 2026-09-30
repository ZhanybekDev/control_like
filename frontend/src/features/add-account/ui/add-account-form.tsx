import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import {
  Button,
  DatePicker,
  Input,
  Label,
  PrefixedInput,
} from '@/shared/ui'
import { CabinetSelect, cabinetIdOf, cabinetValueOf } from '@/entities/cabinet'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  isValidKgPhone,
  normalizeKgPhone,
  filterInstagramInput,
  pinProblemMessage,
  pinProblemOf,
  normalizePin,
  isValidBirthDate,
  normalizeBirthDate,
  CENTRAL_OFFICE_PSSI_NAME,
} from '@/shared/lib'
import { useAccounts, useCreateAccount } from '@/entities/account'
import { ConnectTelegramButton } from '@/features/connect-telegram'

// Prefilled unit for new accounts — the central office; editable per account.
const DEFAULT_PSSI_NAME = CENTRAL_OFFICE_PSSI_NAME

export function AddAccountForm({ onSuccess }: { onSuccess?: () => void } = {}) {
  const { t } = useTranslation()
  const create = useCreateAccount()
  const { data: accounts } = useAccounts()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [pssiName, setPssiName] = useState(DEFAULT_PSSI_NAME)
  const [position, setPosition] = useState('')
  const [pin, setPin] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [phone, setPhone] = useState('')
  const [cabinet, setCabinet] = useState(() => cabinetValueOf(null))

  // Backend stores usernames normalized (trimmed, lowercased) and rejects dupes
  // with 409; we mirror that comparison client-side to block it before submit.
  const normalizedUsername = username.trim().toLowerCase()
  const usernameTaken =
    normalizedUsername.length > 0 &&
    (accounts?.some((a) => a.username === normalizedUsername) ?? false)

  const phoneValid = isValidKgPhone(phone)
  const phoneTouched = phone.trim().length > 0
  const pssiValid = pssiName.trim().length > 0
  const pinProblem = pinProblemOf(pin)
  const pinValid = pinProblem === null
  const pinTouched = pin.trim().length > 0
  const birthDateValid = isValidBirthDate(birthDate)
  const canSubmit =
    username.trim().length > 0 &&
    phoneValid &&
    pssiValid &&
    pinValid &&
    birthDateValid &&
    !usernameTaken

  // A duplicate can still slip past the client check (stale cache / race), so
  // surface the server's 409 with the same localized message instead of raw text.
  const errorMessage = create.isError
    ? create.error instanceof ApiError && create.error.status === 409
      ? t('accounts.add.duplicate')
      : create.error.message
    : null

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    await create.mutateAsync(
      {
        username: username.trim(),
        fullName: fullName.trim() || undefined,
        pssiName: pssiName.trim(),
        position: position.trim() || undefined,
        pin: normalizePin(pin),
        birthDate: normalizeBirthDate(birthDate),
        phone: normalizeKgPhone(phone),
        cabinetId: cabinetIdOf(cabinet),
      },
      {
        onSuccess: () => {
          setUsername('')
          setFullName('')
          setPssiName(DEFAULT_PSSI_NAME)
          setPosition('')
          setPin('')
          setBirthDate('')
          setPhone('')
          setCabinet(cabinetValueOf(null))
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="username">Username</Label>
        <PrefixedInput
          id="username"
          prefix="@"
          value={username}
          onChange={(e) => setUsername(filterInstagramInput(e.target.value))}
          placeholder="john.doe"
          aria-invalid={usernameTaken}
        />
        {usernameTaken ? (
          <p className="text-sm text-destructive">
            {t('accounts.add.duplicate')}
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fullName">{t('fields.fullName')}</Label>
        <Input
          id="fullName"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="John Doe"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pssiName">{t('fields.pssiName')}</Label>
        <ConfigOptionSelect
          id="pssiName"
          category="subdivision"
          value={pssiName}
          onChange={setPssiName}
          invalid={!pssiValid}
        />
        {!pssiValid ? (
          <p className="text-sm text-destructive">{t('accounts.add.pssiRequired')}</p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="position">{t('fields.position')}</Label>
        <ConfigOptionSelect
          id="position"
          category="position"
          value={position}
          onChange={setPosition}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cabinet">{t('cabinets.field')}</Label>
        <CabinetSelect id="cabinet" value={cabinet} onChange={setCabinet} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pin">{t('fields.pin')}</Label>
        <Input
          id="pin"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 14))}
          placeholder={t('fields.pinPlaceholder')}
          aria-invalid={pinTouched && !pinValid}
        />
        {pinTouched && pinProblem ? (
          <p className="text-sm text-destructive">
            {pinProblemMessage(pinProblem)}
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="birthDate">{t('fields.birthDate')}</Label>
        <DatePicker
          id="birthDate"
          className="w-full"
          allowEmpty
          value={birthDate}
          onChange={setBirthDate}
          invalid={birthDate.length > 0 && !birthDateValid}
        />
      </div>
      <div className="space-y-1.5">
        <Label>Telegram</Label>
        {/* Поля для ручного ввода нет: хэндл и чат записывает сам бот, когда
            сотрудник нажимает «Старт». Введённый руками ник расходился бы с
            настоящим, а чат всё равно не появился бы. */}
        <p className="text-sm text-muted-foreground">
          {t('accounts.zapolnitsyaAvtomaticheskiKogdaSotrudnik')}
        </p>
        <ConnectTelegramButton label="Ссылка на бота" className="mt-1 w-fit" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="phone">{t('fields.phone')}</Label>
        <Input
          id="phone"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+996XXXXXXXXX"
          aria-invalid={phoneTouched && !phoneValid}
        />
        {phoneTouched && !phoneValid ? (
          <p className="text-sm text-destructive">
            {t('accounts.add.phoneFormat')}
          </p>
        ) : null}
      </div>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {errorMessage}
        </div>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={create.isPending || !canSubmit}
      >
        <Plus />
        {create.isPending ? t('common.adding') : t('common.add')}
      </Button>
    </form>
  )
}
