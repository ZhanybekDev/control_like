import { useState } from 'react'
import { Check, TriangleAlert, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label, PrefixedInput } from '@/shared/ui'
import {
  formatKgPhoneInput,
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
} from '@/shared/lib'
import { useUpdateAccount, type Account } from '@/entities/account'

// Maps the update endpoint's status codes to localized copy.
function updateErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (error.status === 409)
      return 'Пользователь с таким username уже существует.'
    if (error.status === 404)
      return 'Пользователь не найден — возможно, его удалили.'
  }
  return error.message
}

export function EditAccountRow({
  account,
  onDone,
}: {
  account: Account
  onDone: () => void
}) {
  const update = useUpdateAccount()
  const [username, setUsername] = useState(account.username)
  const [fullName, setFullName] = useState(account.fullName ?? '')
  const [pssiName, setPssiName] = useState(account.pssiName)
  const [position, setPosition] = useState(account.position ?? '')
  const [pin, setPin] = useState(account.pin ?? '')
  const [birthDate, setBirthDate] = useState(account.birthDate ?? '')
  const [telegram, setTelegram] = useState(account.telegramUsername ?? '')
  const [phone, setPhone] = useState(() => formatKgPhoneInput(account.phone))

  const usernameValid = username.trim().length > 0
  const phoneValid = isValidKgPhone(phone)
  const telegramValid =
    telegram.trim().length === 0 || isValidTelegramUsername(telegram)
  const pssiValid = pssiName.trim().length > 0
  // ПИН и дата рождения необязательны при редактировании: у старых аккаунтов их
  // может не быть, и это не должно блокировать правку других полей (напр. логина).
  // Проверяем формат только когда поле заполнено; пустое — оставляем как есть.
  const pinValid = pin.trim().length === 0 || isValidPin(pin)
  const birthDateValid =
    birthDate.trim().length === 0 || isValidBirthDate(birthDate)
  const canSave =
    usernameValid &&
    phoneValid &&
    telegramValid &&
    pssiValid &&
    pinValid &&
    birthDateValid

  function save() {
    if (!canSave) return
    update.mutate(
      {
        id: account.id,
        payload: {
          username: username.trim(),
          fullName: fullName.trim() || undefined,
          pssiName: pssiName.trim(),
          position: position.trim() || undefined,
          // Пустое поле → не отправляем (оставляем как было); непустое → нормализуем.
          pin: pin.trim() ? normalizePin(pin) : undefined,
          birthDate: birthDate.trim() ? normalizeBirthDate(birthDate) : undefined,
          // Пустое поле → null (явно стираем ник); непустое → нормализованный.
          telegramUsername: telegram.trim()
            ? normalizeTelegramUsername(telegram)
            : null,
          phone: normalizeKgPhone(phone),
        },
      },
      { onSuccess: onDone },
    )
  }

  const errorMessage = updateErrorMessage(update.error)

  return (
    <div className="flex flex-col gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={`username-${account.id}`}>Username</Label>
        <PrefixedInput
          id={`username-${account.id}`}
          prefix="@"
          value={username}
          onChange={(e) => setUsername(filterInstagramInput(e.target.value))}
          placeholder="username"
          aria-label="Username"
          aria-invalid={!usernameValid}
        />
        {!usernameValid ? (
          <p className="text-sm text-destructive">Username не может быть пустым.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`fullName-${account.id}`}>Имя</Label>
        <Input
          id={`fullName-${account.id}`}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Имя"
          aria-label="Имя"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`pssiName-${account.id}`}>Название ПССИ</Label>
        <Input
          id={`pssiName-${account.id}`}
          value={pssiName}
          onChange={(e) => setPssiName(e.target.value)}
          placeholder="Центральный аппарат"
          aria-label="Название ПССИ"
          aria-invalid={!pssiValid}
        />
        {!pssiValid ? (
          <p className="text-sm text-destructive">Укажите название ПССИ.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`position-${account.id}`}>Должность</Label>
        <Input
          id={`position-${account.id}`}
          value={position}
          onChange={(e) => setPosition(e.target.value)}
          placeholder="SMM-специалист"
          aria-label="Должность"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`pin-${account.id}`}>ПИН</Label>
        <Input
          id={`pin-${account.id}`}
          value={pin}
          inputMode="numeric"
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 14))}
          placeholder="14 цифр"
          aria-label="ПИН"
          aria-invalid={!pinValid}
        />
        {!pinValid ? (
          <p className="text-sm text-destructive">ПИН — ровно 14 цифр.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`birthDate-${account.id}`}>Дата рождения</Label>
        <Input
          id={`birthDate-${account.id}`}
          value={birthDate}
          type="date"
          onChange={(e) => setBirthDate(e.target.value)}
          aria-label="Дата рождения"
          aria-invalid={birthDate.length > 0 && !birthDateValid}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`telegram-${account.id}`}>Telegram</Label>
        <PrefixedInput
          id={`telegram-${account.id}`}
          prefix="@"
          value={telegram}
          onChange={(e) => setTelegram(filterTelegramInput(e.target.value))}
          placeholder="username"
          aria-label="Telegram"
          aria-invalid={telegram.trim().length > 0 && !telegramValid}
        />
        {telegram.trim().length > 0 && !telegramValid ? (
          <p className="text-sm text-destructive">
            Логин: латинские буквы, цифры, «_», 5–32 символа.
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`phone-${account.id}`}>Телефон</Label>
        <Input
          id={`phone-${account.id}`}
          value={phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          onChange={(e) => setPhone(formatKgPhoneInput(e.target.value))}
          placeholder="+996 XXX XXX XXX"
          aria-label="Телефон"
          aria-invalid={!phoneValid}
        />
        {!phoneValid ? (
          <p className="text-sm text-destructive">
            Введи номер в формате +996 XXX XXX XXX.
          </p>
        ) : null}
      </div>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {errorMessage}
        </div>
      ) : null}

      <div className="flex gap-2 pt-1">
        <Button size="sm" onClick={save} disabled={update.isPending || !canSave}>
          <Check />
          {update.isPending ? 'Сохраняю…' : 'Сохранить'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          <X />
          Отмена
        </Button>
      </div>
    </div>
  )
}
