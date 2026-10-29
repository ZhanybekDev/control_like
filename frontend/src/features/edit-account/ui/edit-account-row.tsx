import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Check, ImageUp, Trash2, TriangleAlert, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import {
  Button,
  DatePicker,
  Input,
  Label,
  PrefixedInput,
  Switch,
  UserAvatar,
} from '@/shared/ui'
import { CabinetSelect, cabinetIdOf, cabinetValueOf } from '@/entities/cabinet'
import { ConfigOptionSelect } from '@/entities/config-option'
import { ViewAccountPassword } from '@/entities/account-password'
import { ConnectTelegramButton } from '@/features/connect-telegram'
import { ResetAccountPasswordButton } from '@/features/reset-account-password'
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
  CENTRAL_OFFICE_PSSI_NAME,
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
function updateErrorMessage(error: Error | null, t: TFunction): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (error.status === 409)
      return t('accounts.edit.duplicate')
    if (error.status === 404)
      return t('accounts.edit.notFound')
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
  const { t } = useTranslation()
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
      setAvatarError(t('accounts.edit.pickImage'))
      return
    }
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      setAvatarError(t('accounts.edit.fileTooBig'))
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
      setAvatarError(t('accounts.edit.imageFailed'))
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
  const [isContractor, setIsContractor] = useState(account.isContractor)
  const [secondedTo, setSecondedTo] = useState(account.secondedTo ?? '')
  const [secondedFrom, setSecondedFrom] = useState(account.secondedFrom ?? '')
  const [secondedUntil, setSecondedUntil] = useState(account.secondedUntil ?? '')
  const [cabinet, setCabinet] = useState(() => cabinetValueOf(account.cabinetId))

  // Правило одно на обе формы и зеркалит серверное: показать отказ до отправки
  // честнее, чем после.
  const secondmentProblemText = secondmentProblem(
    { pssiName, secondedTo, secondedFrom, secondedUntil },
    t,
  )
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
          isContractor:
            pssiName === CENTRAL_OFFICE_PSSI_NAME ? isContractor : false,
          // `null` снимает командировку, а не «оставить как было»: пустые поля
          // на форме — это и есть команда вернуть человека в свой район.
          secondedTo: secondedTo.trim() || null,
          secondedFrom: secondedTo.trim() ? secondedFrom || null : null,
          secondedUntil: secondedTo.trim() ? secondedUntil || null : null,
          cabinetId: cabinetIdOf(cabinet),
        },
      },
      { onSuccess: onDone },
    )
  }

  const errorMessage = updateErrorMessage(update.error, t)

  return (
    <div className="flex flex-col gap-3">
      <div className="space-y-1.5">
        <Label>{t('accounts.foto')}</Label>
        <div className="flex items-center gap-4">
          {avatarOverride ? (
            <UserAvatar
              name={account.fullName || account.username}
              src={avatarOverride.url}
              className="size-16 text-xl"
              zoomable
            />
          ) : (
            <AccountAvatar
              account={account}
              className="size-16 text-xl"
              zoomable
            />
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
                ? t('common.processing')
                : uploadAvatar.isPending
                  ? t('common.uploading')
                  : t('accounts.edit.uploadPhoto')}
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
                {t('accounts.udalitFoto')}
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
          <p className="text-sm text-destructive">{t('accounts.usernameNeMozhetByt')}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`fullName-${account.id}`}>{t('cvForm.firstName')}</Label>
        <Input
          id={`fullName-${account.id}`}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder={t('fields.fullName')}
          aria-label={t('fields.fullName')}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`pssiName-${account.id}`}>{t('fields.pssiName')}</Label>
        <ConfigOptionSelect
          id={`pssiName-${account.id}`}
          category="subdivision"
          value={pssiName}
          onChange={setPssiName}
          ariaLabel={t('fields.pssiName')}
          invalid={!pssiValid}
        />
        {!pssiValid ? (
          <p className="text-sm text-destructive">{t('accounts.add.pssiRequired')}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`position-${account.id}`}>{t('fields.position')}</Label>
        <ConfigOptionSelect
          id={`position-${account.id}`}
          category="position"
          value={position}
          onChange={setPosition}
          ariaLabel={t('fields.position')}
        />
      </div>

      {pssiName === CENTRAL_OFFICE_PSSI_NAME ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <div className="space-y-0.5">
            <Label htmlFor={`contractor-${account.id}`}>
              {t('accounts.contractor.label')}
            </Label>
            <p className="text-xs text-muted-foreground">
              {t('accounts.contractor.hint')}
            </p>
          </div>
          <Switch
            id={`contractor-${account.id}`}
            checked={isContractor}
            onCheckedChange={setIsContractor}
            aria-label={t('accounts.contractor.label')}
          />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={`cabinet-${account.id}`}>{t('cabinets.field')}</Label>
        <CabinetSelect
          id={`cabinet-${account.id}`}
          value={cabinet}
          onChange={setCabinet}
        />
        <p className="text-xs text-muted-foreground">{t('cabinets.fieldHint')}</p>
      </div>

      {/* Командировка. Родное подразделение выше остаётся нетронутым: человек в
          него вернётся, и подменять его на время отъезда значило бы потерять,
          откуда он. */}
      <div className="space-y-1.5 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`secondedTo-${account.id}`}>
            {t('secondment.secondedTo')}
          </Label>
          {secondedTo.trim() !== '' ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={clearSecondment}
            >
              {t('secondment.returnHome')}
            </Button>
          ) : null}
        </div>
        <ConfigOptionSelect
          id={`secondedTo-${account.id}`}
          category="subdivision"
          value={secondedTo}
          onChange={setSecondedTo}
          ariaLabel={t('secondment.district')}
          placeholder={t('secondment.notSeconded')}
          invalid={!secondmentValid}
        />
        {secondedTo.trim() !== '' ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`secondedFrom-${account.id}`}>
                {t('secondment.from')}
              </Label>
              <DatePicker
                id={`secondedFrom-${account.id}`}
                className="w-full"
                allowEmpty
                ariaLabel={t('secondment.fromDate')}
                value={secondedFrom}
                onChange={setSecondedFrom}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`secondedUntil-${account.id}`}>
                {t('secondment.until')}
              </Label>
              <DatePicker
                id={`secondedUntil-${account.id}`}
                className="w-full"
                allowEmpty
                ariaLabel={t('secondment.untilDate')}
                value={secondedUntil}
                onChange={setSecondedUntil}
              />
              <p className="text-xs text-muted-foreground">
                {t('secondment.untilHint')}
              </p>
            </div>
          </div>
        ) : null}
        {secondmentProblemText !== null ? (
          <p className="text-sm text-destructive">{secondmentProblemText}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`pin-${account.id}`}>{t('fields.pin')}</Label>
        <Input
          id={`pin-${account.id}`}
          value={pin}
          inputMode="numeric"
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 14))}
          placeholder="14 цифр"
          aria-label={t('fields.pin')}
          aria-invalid={!pinValid}
        />
        {pinProblem ? (
          <p className="text-sm text-destructive">
            {pinProblemMessage(pinProblem)}
          </p>
        ) : pinIsTemporary ? (
          <p className="text-xs text-muted-foreground">
            {t('accounts.vremennyyPinSotrudnikZamenit')}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`birthDate-${account.id}`}>{t('fields.birthDate')}</Label>
        <DatePicker
          id={`birthDate-${account.id}`}
          className="w-full"
          allowEmpty
          ariaLabel={t('fields.birthDate')}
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
            : t('accounts.edit.telegramPending')}
        </p>
        <ConnectTelegramButton label={t('fields.botLink')} className="mt-1 w-fit" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`phone-${account.id}`}>{t('fields.phone')}</Label>
        <Input
          id={`phone-${account.id}`}
          value={phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          onChange={(e) => setPhone(formatKgPhoneInput(e.target.value))}
          placeholder="+996 XXX XXX XXX"
          aria-label={t('fields.phone')}
          aria-invalid={!phoneValid}
        />
        {!phoneValid ? (
          <p className="text-sm text-destructive">
            {t('register.phoneFormat')}
          </p>
        ) : null}
      </div>

      <div className="space-y-2 rounded-lg border border-border p-3">
        <Label>Пароль для входа</Label>
        <ViewAccountPassword key={account.id} kind="account" id={account.id} />
        <ResetAccountPasswordButton
          accountId={account.id}
          displayName={account.fullName || `@${account.username}`}
        />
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
          {update.isPending ? t('common.saving') : t('common.save')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          <X />
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
