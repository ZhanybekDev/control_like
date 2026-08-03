import { useState, type FormEvent } from 'react'
import { KeyRound, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  PasswordInput,
  PrefixedInput,
} from '@/shared/ui'
import {
  filterTelegramInput,
  isValidPin,
  isValidTelegramUsername,
  normalizePin,
} from '@/shared/lib'
import { ENV } from '@/shared/config'
import {
  useCompleteSetup,
  useCurrentUser,
  type ProfileField,
} from '@/entities/session'

const MIN_PASSWORD_LENGTH = 6
const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

// Мастер первого входа, закрыть нельзя. Спрашивает ровно то, чего не хватает:
// ПИН (без него не войти в следующий раз), постоянный пароль вместо временного и
// те поля профиля, которые пусты. Обязательны только ПИН и пароль — требовать
// остальное значило бы запереть в приложении того, кто чего-то не знает: окно
// не закрывается.
export function AccountSetupDialog() {
  const { data: user } = useCurrentUser()
  const setup = useCompleteSetup()

  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [profile, setProfile] = useState<Record<ProfileField, string>>({
    fullName: '',
    birthDate: '',
    position: '',
    telegramUsername: '',
  })
  // Отложенные поля живут только в этой сессии: сервер о них не знает, и в
  // следующий вход мастер спросит снова.
  const [profileSkipped, setProfileSkipped] = useState(false)

  const needsPin = user?.mustSetPin === true
  const needsPassword = user?.mustChangePassword === true
  const missing = profileSkipped ? [] : (user?.missingProfile ?? [])
  const open = needsPin || needsPassword || missing.length > 0

  const set = (field: ProfileField, value: string) =>
    setProfile((prev) => ({ ...prev, [field]: value }))

  const pinOk = !needsPin || isValidPin(pin)
  const passwordOk =
    !needsPassword ||
    (password.length >= MIN_PASSWORD_LENGTH && password === confirm)
  // Пустое поле профиля допустимо (его отложили), набранное «наполовину» — нет.
  const profileOk = missing.every((field) => {
    const value = profile[field]
    if (value.length === 0) return true
    if (field === 'telegramUsername') return isValidTelegramUsername(value)
    if (field === 'birthDate') return BIRTH_DATE_REGEX.test(value)
    return true
  })
  const canSubmit = pinOk && passwordOk && profileOk && !setup.isPending

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    const filled: Partial<Record<ProfileField, string>> = {}
    for (const field of missing) {
      if (profile[field].length > 0) filled[field] = profile[field]
    }

    const payload = {
      ...filled,
      pin: needsPin ? normalizePin(pin) : undefined,
      newPassword: needsPassword ? password : undefined,
    }

    // Отправлять нечего — человек только отложил профиль. Пустой запрос сервер
    // и так отвергает, поэтому просто закрываем окно.
    if (Object.values(payload).every((value) => value === undefined)) {
      setProfileSkipped(true)
      return
    }

    // Отметка «отложил» ставится только после успеха: если сохранение упадёт
    // (например, ПИН занят), поля не должны исчезнуть на второй попытке.
    setup.mutate(payload, { onSuccess: () => setProfileSkipped(true) })
  }

  const nothingRequired = !needsPin && !needsPassword

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        hideClose
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" />
            {needsPin ? 'Заполните профиль' : 'Смените пароль'}
          </DialogTitle>
          <DialogDescription>
            {needsPin
              ? 'Вы вошли по номеру WhatsApp. Заполните недостающие данные — дальше входить нужно по ПИНу.'
              : needsPassword
                ? 'Вы вошли с временным паролем. Задайте новый, чтобы продолжить.'
                : 'В профиле не хватает данных. Заполните их или пропустите — спросим при следующем входе.'}
          </DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          {needsPin ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-pin">ПИН (14 цифр)</Label>
              <Input
                id="setup-pin"
                inputMode="numeric"
                autoFocus
                placeholder="1234 5678 9012 34"
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                aria-invalid={pin.length > 0 && !isValidPin(pin)}
              />
              {pin.length > 0 && !isValidPin(pin) ? (
                <p className="text-xs text-destructive">
                  ПИН — это ровно 14 цифр.
                </p>
              ) : null}
            </div>
          ) : null}

          {missing.includes('fullName') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-full-name">ФИО</Label>
              <Input
                id="setup-full-name"
                value={profile.fullName}
                onChange={(event) => set('fullName', event.target.value)}
              />
            </div>
          ) : null}

          {missing.includes('birthDate') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-birth-date">Дата рождения</Label>
              <Input
                id="setup-birth-date"
                type="date"
                value={profile.birthDate}
                onChange={(event) => set('birthDate', event.target.value)}
              />
            </div>
          ) : null}

          {missing.includes('position') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-position">Должность</Label>
              <Input
                id="setup-position"
                value={profile.position}
                onChange={(event) => set('position', event.target.value)}
              />
            </div>
          ) : null}

          {missing.includes('telegramUsername') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-telegram">Telegram</Label>
              <PrefixedInput
                id="setup-telegram"
                prefix="@"
                autoComplete="off"
                placeholder="ivan_kg"
                value={profile.telegramUsername}
                onChange={(event) =>
                  set('telegramUsername', filterTelegramInput(event.target.value))
                }
                aria-invalid={
                  profile.telegramUsername.length > 0 &&
                  !isValidTelegramUsername(profile.telegramUsername)
                }
              />
              <p className="text-xs text-muted-foreground">
                Нужен, чтобы бот присылал напоминания.{' '}
                {ENV.telegramBotUsername ? (
                  <>
                    После сохранения откройте{' '}
                    <a
                      className="underline underline-offset-4"
                      href={`https://t.me/${ENV.telegramBotUsername}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      бота
                    </a>{' '}
                    и нажмите «Старт».
                  </>
                ) : (
                  'После сохранения откройте бота в Telegram и нажмите «Старт».'
                )}
              </p>
            </div>
          ) : null}

          {needsPassword ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="setup-password">Новый пароль</Label>
                <PasswordInput
                  id="setup-password"
                  autoComplete="new-password"
                  autoFocus={!needsPin}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {password.length > 0 &&
                password.length < MIN_PASSWORD_LENGTH ? (
                  <p className="text-xs text-destructive">
                    Минимум {MIN_PASSWORD_LENGTH} символов.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="setup-confirm">Повторите пароль</Label>
                <PasswordInput
                  id="setup-confirm"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
                {confirm.length > 0 && confirm !== password ? (
                  <p className="text-xs text-destructive">
                    Пароли не совпадают.
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {setup.isError ? (
            <p className="flex items-center gap-1.5 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {setup.error.message}
            </p>
          ) : null}

          <Button type="submit" disabled={!canSubmit}>
            {setup.isPending
              ? 'Сохраняю…'
              : nothingRequired &&
                  missing.every((field) => profile[field].length === 0)
                ? 'Заполню позже'
                : 'Сохранить'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
