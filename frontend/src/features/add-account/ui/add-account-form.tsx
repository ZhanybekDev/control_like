import { useState, type FormEvent } from 'react'
import { Plus, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label, PrefixedInput } from '@/shared/ui'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  isValidKgPhone,
  normalizeKgPhone,
  isValidTelegramUsername,
  normalizeTelegramUsername,
  filterTelegramInput,
  filterInstagramInput,
  isValidPin,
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
  const create = useCreateAccount()
  const { data: accounts } = useAccounts()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [pssiName, setPssiName] = useState(DEFAULT_PSSI_NAME)
  const [position, setPosition] = useState('')
  const [pin, setPin] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [telegram, setTelegram] = useState('')
  const [phone, setPhone] = useState('')

  // Backend stores usernames normalized (trimmed, lowercased) and rejects dupes
  // with 409; we mirror that comparison client-side to block it before submit.
  const normalizedUsername = username.trim().toLowerCase()
  const usernameTaken =
    normalizedUsername.length > 0 &&
    (accounts?.some((a) => a.username === normalizedUsername) ?? false)

  const phoneValid = isValidKgPhone(phone)
  const phoneTouched = phone.trim().length > 0
  const telegramValid =
    telegram.trim().length === 0 || isValidTelegramUsername(telegram)
  const pssiValid = pssiName.trim().length > 0
  const pinValid = isValidPin(pin)
  const pinTouched = pin.trim().length > 0
  const birthDateValid = isValidBirthDate(birthDate)
  const canSubmit =
    username.trim().length > 0 &&
    phoneValid &&
    telegramValid &&
    pssiValid &&
    pinValid &&
    birthDateValid &&
    !usernameTaken

  // A duplicate can still slip past the client check (stale cache / race), so
  // surface the server's 409 with the same localized message instead of raw text.
  const errorMessage = create.isError
    ? create.error instanceof ApiError && create.error.status === 409
      ? 'Этот пользователь уже есть в списке.'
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
        telegramUsername: telegram.trim()
          ? normalizeTelegramUsername(telegram)
          : undefined,
        phone: normalizeKgPhone(phone),
      },
      {
        onSuccess: () => {
          setUsername('')
          setFullName('')
          setPssiName(DEFAULT_PSSI_NAME)
          setPosition('')
          setPin('')
          setBirthDate('')
          setTelegram('')
          setPhone('')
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
            Этот пользователь уже есть в списке.
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fullName">Имя</Label>
        <Input
          id="fullName"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="John Doe"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pssiName">Название ПССИ</Label>
        <ConfigOptionSelect
          id="pssiName"
          category="subdivision"
          value={pssiName}
          onChange={setPssiName}
          invalid={!pssiValid}
        />
        {!pssiValid ? (
          <p className="text-sm text-destructive">Укажите название ПССИ.</p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="position">Должность</Label>
        <ConfigOptionSelect
          id="position"
          category="position"
          value={position}
          onChange={setPosition}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pin">ПИН</Label>
        <Input
          id="pin"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 14))}
          placeholder="14 цифр"
          aria-invalid={pinTouched && !pinValid}
        />
        {pinTouched && !pinValid ? (
          <p className="text-sm text-destructive">
            ПИН — ровно 14 цифр.
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="birthDate">Дата рождения</Label>
        <Input
          id="birthDate"
          type="date"
          value={birthDate}
          onChange={(e) => setBirthDate(e.target.value)}
          aria-invalid={birthDate.length > 0 && !birthDateValid}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="telegram">Telegram</Label>
        <PrefixedInput
          id="telegram"
          prefix="@"
          value={telegram}
          onChange={(e) => setTelegram(filterTelegramInput(e.target.value))}
          placeholder="username"
          aria-invalid={telegram.trim().length > 0 && !telegramValid}
        />
        {telegram.trim().length > 0 && !telegramValid ? (
          <p className="text-sm text-destructive">
            Логин: латинские буквы, цифры, «_», 5–32 символа.
          </p>
        ) : null}
        {/* Хэндл можно вписать руками, но чат с ботом (без него не уходят
            напоминания) появляется только после «Старт» — ссылку удобно
            переслать сотруднику. */}
        <ConnectTelegramButton label="Ссылка на бота" className="mt-1 w-fit" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="phone">Телефон</Label>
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
            Введи номер в формате +996XXXXXXXXX.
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
        {create.isPending ? 'Добавляю…' : 'Добавить'}
      </Button>
    </form>
  )
}
