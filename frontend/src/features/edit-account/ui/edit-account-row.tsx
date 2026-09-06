import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Check, ImageUp, Trash2, TriangleAlert, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import {
  Button,
  DatePicker,
  Input,
  Label,
  PrefixedInput,
  UserAvatar,
} from '@/shared/ui'
import { ConfigOptionSelect } from '@/entities/config-option'
import { ConnectTelegramButton } from '@/features/connect-telegram'
import {
  formatKgPhoneInput,
  isValidKgPhone,
  normalizeKgPhone,
  filterInstagramInput,
  pinProblemMessage,
  isGenuinePin,
  pinProblemOf,
  normalizePin,
  isValidBirthDate,
  normalizeBirthDate,
  MAX_IMAGE_INPUT_BYTES,
  isHeic,
  prepareImageForUpload,
} from '@/shared/lib'
import {
  AccountAvatar,
  secondmentProblem,
  useRemoveAccountAvatar,
  useUpdateAccount,
  useUploadAccountAvatar,
  type Account,
} from '@/entities/account'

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
  const uploadAvatar = useUploadAccountAvatar()
  const removeAvatar = useRemoveAccountAvatar()
  const fileRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  // null → use the server avatar (AccountAvatar); { url } → a local override just
  // set by this session (uploaded photo URL, or null after a remove).
  const [avatarOverride, setAvatarOverride] = useState<{
    url: string | null
  } | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)

  // Free the last object URL when the dialog unmounts.
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  const hasAvatarNow = avatarOverride
    ? avatarOverride.url !== null
    : Boolean(account.hasAvatar)

  async function onPickAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // allow re-selecting the same file
    if (!file) return
    setAvatarError(null)
    if (!file.type.startsWith('image/') && !isHeic(file)) {
      setAvatarError('Выбери изображение (JPEG, PNG, HEIC и т.д.).')
      return
    }
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      setAvatarError('Файл слишком большой — более 30 МБ.')
      return
    }

    setConverting(true)
    try {
      // HEIC (iPhone) is converted to JPEG here; every image is downscaled to a
      // small JPEG so what's stored is compact and displays in any browser.
      const prepared = await prepareImageForUpload(file, 'avatar')
      const url = URL.createObjectURL(prepared)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = url
      setAvatarOverride({ url })
      uploadAvatar.mutate(
        { id: account.id, file: prepared },
        {
          onError: (error) => {
            setAvatarOverride(null)
            setAvatarError(error.message)
          },
        },
      )
    } catch {
      setAvatarError('Не удалось обработать изображение — попробуй другое.')
    } finally {
      setConverting(false)
    }
  }

  function onRemoveAvatar() {
    removeAvatar.mutate(account.id, {
      onSuccess: () => setAvatarOverride({ url: null }),
    })
  }

  const [username, setUsername] = useState(account.username)
  const [fullName, setFullName] = useState(account.fullName ?? '')
  const [pssiName, setPssiName] = useState(account.pssiName)
  const [position, setPosition] = useState(account.position ?? '')
  const [pin, setPin] = useState(account.pin ?? '')
  const [birthDate, setBirthDate] = useState(account.birthDate ?? '')
  const [phone, setPhone] = useState(() => formatKgPhoneInput(account.phone))
  const [secondedTo, setSecondedTo] = useState(account.secondedTo ?? '')
  const [secondedFrom, setSecondedFrom] = useState(account.secondedFrom ?? '')
  const [secondedUntil, setSecondedUntil] = useState(account.secondedUntil ?? '')

  // Правило одно на обе формы и зеркалит серверное: показать отказ до отправки
  // честнее, чем после.
  const secondmentProblemText = secondmentProblem({
    pssiName,
    secondedTo,
    secondedFrom,
    secondedUntil,
  })
  const secondmentValid = secondmentProblemText === null

  const usernameValid = username.trim().length > 0
  const phoneValid = isValidKgPhone(phone)
  const pssiValid = pssiName.trim().length > 0
  // ПИН и дата рождения необязательны при редактировании: у старых аккаунтов их
  // может не быть, и это не должно блокировать правку других полей (напр. логина).
  // Проверяем формат только когда поле заполнено; пустое — оставляем как есть.
  // Временный ПИН (ведущие нули вместо номера) строгую проверку не проходит, но
  // ошибкой здесь не является: его выдала сама система, а настоящего админ не
  // знает — за ним и затевалась рассылка. Считать его ошибкой значило бы
  // запереть правку телефона, должности и ФИО у всех, кому он назначен.
  const pinUnchanged = pin === (account.pin ?? '')
  const pinProblem =
    pin.trim().length === 0 || pinUnchanged ? null : pinProblemOf(pin)
  const pinIsTemporary = pinUnchanged && !isGenuinePin(pin)
  const pinValid = pinProblem === null
  const birthDateValid =
    birthDate.trim().length === 0 || isValidBirthDate(birthDate)
  const canSave =
    usernameValid &&
    phoneValid &&
    pssiValid &&
    pinValid &&
    birthDateValid &&
    secondmentValid

  function clearSecondment() {
    setSecondedTo('')
    setSecondedFrom('')
    setSecondedUntil('')
  }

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
          phone: normalizeKgPhone(phone),
          // `null` снимает командировку, а не «оставить как было»: пустые поля
          // на форме — это и есть команда вернуть человека в свой район.
          secondedTo: secondedTo.trim() || null,
          secondedFrom: secondedTo.trim() ? secondedFrom || null : null,
          secondedUntil: secondedTo.trim() ? secondedUntil || null : null,
        },
      },
      { onSuccess: onDone },
    )
  }

  const errorMessage = updateErrorMessage(update.error)

  return (
    <div className="flex flex-col gap-3">
      <div className="space-y-1.5">
        <Label>Фото</Label>
        <div className="flex items-center gap-4">
          {avatarOverride ? (
            <UserAvatar
              name={account.fullName || account.username}
              src={avatarOverride.url}
              className="size-16 text-xl"
            />
          ) : (
            <AccountAvatar account={account} className="size-16 text-xl" />
          )}
          <div className="flex flex-col gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={onPickAvatar}
            />
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploadAvatar.isPending || converting}
            >
              <ImageUp />
              {converting
                ? 'Обрабатываю…'
                : uploadAvatar.isPending
                  ? 'Загружаю…'
                  : 'Загрузить фото'}
            </Button>
            {hasAvatarNow ? (
              <Button
                size="sm"
                variant="ghost"
                type="button"
                onClick={onRemoveAvatar}
                disabled={removeAvatar.isPending}
              >
                <Trash2 className="text-destructive" />
                Удалить фото
              </Button>
            ) : null}
          </div>
        </div>
        {avatarError ? (
          <p className="text-sm text-destructive">{avatarError}</p>
        ) : null}
      </div>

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
        <ConfigOptionSelect
          id={`pssiName-${account.id}`}
          category="subdivision"
          value={pssiName}
          onChange={setPssiName}
          ariaLabel="Название ПССИ"
          invalid={!pssiValid}
        />
        {!pssiValid ? (
          <p className="text-sm text-destructive">Укажите название ПССИ.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`position-${account.id}`}>Должность</Label>
        <ConfigOptionSelect
          id={`position-${account.id}`}
          category="position"
          value={position}
          onChange={setPosition}
          ariaLabel="Должность"
        />
      </div>

      {/* Командировка. Родное подразделение выше остаётся нетронутым: человек в
          него вернётся, и подменять его на время отъезда значило бы потерять,
          откуда он. */}
      <div className="space-y-1.5 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`secondedTo-${account.id}`}>Откомандирован в</Label>
          {secondedTo.trim() !== '' ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={clearSecondment}
            >
              Вернуть в своё
            </Button>
          ) : null}
        </div>
        <ConfigOptionSelect
          id={`secondedTo-${account.id}`}
          category="subdivision"
          value={secondedTo}
          onChange={setSecondedTo}
          ariaLabel="Район командировки"
          placeholder="Не откомандирован"
          invalid={!secondmentValid}
        />
        {secondedTo.trim() !== '' ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`secondedFrom-${account.id}`}>С какого дня</Label>
              <DatePicker
                id={`secondedFrom-${account.id}`}
                className="w-full"
                allowEmpty
                ariaLabel="Дата отъезда"
                value={secondedFrom}
                onChange={setSecondedFrom}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`secondedUntil-${account.id}`}>По какой день</Label>
              <DatePicker
                id={`secondedUntil-${account.id}`}
                className="w-full"
                allowEmpty
                ariaLabel="Дата возвращения"
                value={secondedUntil}
                onChange={setSecondedUntil}
              />
              <p className="text-xs text-muted-foreground">
                Пусто — срок возвращения пока не назначен.
              </p>
            </div>
          </div>
        ) : null}
        {secondmentProblemText !== null ? (
          <p className="text-sm text-destructive">{secondmentProblemText}</p>
        ) : null}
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
        {pinProblem ? (
          <p className="text-sm text-destructive">
            {pinProblemMessage(pinProblem)}
          </p>
        ) : pinIsTemporary ? (
          <p className="text-xs text-muted-foreground">
            Временный ПИН — сотрудник заменит его настоящим при первом входе.
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`birthDate-${account.id}`}>Дата рождения</Label>
        <DatePicker
          id={`birthDate-${account.id}`}
          className="w-full"
          allowEmpty
          ariaLabel="Дата рождения"
          invalid={birthDate.length > 0 && !birthDateValid}
          value={birthDate}
          onChange={setBirthDate}
        />
      </div>

      <div className="space-y-1.5">
        <Label>Telegram</Label>
        {/* Ручного ввода нет: хэндл и чат записывает сам бот по «Старт».
            Введённый руками ник расходился бы с настоящим, а чат — то, что
            нужно для напоминаний, — всё равно не появился бы. */}
        <p className="text-sm text-muted-foreground">
          {account.telegramUsername
            ? `@${account.telegramUsername} — записан ботом`
            : 'Заполнится, когда сотрудник отправит боту /link.'}
        </p>
        <ConnectTelegramButton label="Ссылка на бота" className="mt-1 w-fit" />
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
