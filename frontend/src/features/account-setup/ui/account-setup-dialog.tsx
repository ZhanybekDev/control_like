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
import { useCompleteSetup, useCurrentUser } from '@/entities/session'

const MIN_PASSWORD_LENGTH = 6

// Мастер первого входа, закрыть нельзя. Показывается тому, кто вошёл по номеру
// WhatsApp: он задаёт свой ПИН (дальше входит по нему) и постоянный пароль
// вместо временного. Оба поля показываются по своему условию — сотрудник с уже
// заданным ПИНом, но временным паролем увидит только пароль, и наоборот.
export function AccountSetupDialog() {
  const { data: user } = useCurrentUser()
  const setup = useCompleteSetup()

  const [pin, setPin] = useState('')
  const [telegram, setTelegram] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  // Отложенный Telegram живёт только в этой сессии: сервер о нём ничего не
  // знает, `mustSetTelegram` останется true, и в следующий вход спросим снова.
  const [telegramSkipped, setTelegramSkipped] = useState(false)

  const needsPin = user?.mustSetPin === true
  const needsPassword = user?.mustChangePassword === true
  const needsTelegram = user?.mustSetTelegram === true && !telegramSkipped
  const open = needsPin || needsPassword || needsTelegram

  const pinOk = !needsPin || isValidPin(pin)
  // Telegram — единственное поле, которое можно отложить: ПИН и пароль нужны,
  // чтобы вообще войти в следующий раз, а Telegram лишь доставляет напоминания.
  // Пустое поле допустимо, набранное «наполовину» — нет.
  const telegramOk =
    telegram.length === 0 || isValidTelegramUsername(telegram)
  const passwordOk =
    !needsPassword || (password.length >= MIN_PASSWORD_LENGTH && password === confirm)
  const canSubmit = pinOk && telegramOk && passwordOk && !setup.isPending

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    const payload = {
      pin: needsPin ? normalizePin(pin) : undefined,
      telegramUsername:
        needsTelegram && telegram.length > 0 ? telegram : undefined,
      newPassword: needsPassword ? password : undefined,
    }

    const postponingTelegram = needsTelegram && telegram.length === 0

    // Отправлять нечего — человек только отложил Telegram. Пустой запрос сервер
    // и так отвергает, поэтому просто закрываем окно.
    if (!payload.pin && !payload.telegramUsername && !payload.newPassword) {
      setTelegramSkipped(true)
      return
    }

    // Отметка «отложил» ставится только после успеха: если сохранение упадёт
    // (например, ПИН занят), поле Telegram не должно исчезнуть из-под рук на
    // второй попытке.
    setup.mutate(payload, {
      onSuccess: () => {
        if (postponingTelegram) setTelegramSkipped(true)
      },
    })
  }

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
            {needsPin ? 'Заполните профиль' : needsTelegram ? 'Укажите Telegram' : 'Смените пароль'}
          </DialogTitle>
          <DialogDescription>
            {needsPin
              ? 'Вы вошли по номеру WhatsApp. Заполните недостающие данные — дальше входить нужно по ПИНу.'
              : needsTelegram
                ? 'Не хватает Telegram — без него бот не сможет присылать напоминания.'
                : 'Вы вошли с временным паролем. Задайте новый, чтобы продолжить.'}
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

          {needsTelegram ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-telegram">Telegram</Label>
              <PrefixedInput
                id="setup-telegram"
                prefix="@"
                autoComplete="off"
                autoFocus={!needsPin}
                placeholder="ivan_kg"
                value={telegram}
                onChange={(event) =>
                  setTelegram(filterTelegramInput(event.target.value))
                }
                aria-invalid={
                  telegram.length > 0 && !isValidTelegramUsername(telegram)
                }
              />
              <p className="text-xs text-muted-foreground">
                Нужен, чтобы бот присылал напоминания. Можно оставить пустым —
                спросим при следующем входе.{' '}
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
                  autoFocus={!needsPin && !needsTelegram}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {password.length > 0 && password.length < MIN_PASSWORD_LENGTH ? (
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
                  <p className="text-xs text-destructive">Пароли не совпадают.</p>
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
              : needsTelegram && telegram.length === 0 && !needsPin && !needsPassword
                ? 'Заполню позже'
                : 'Сохранить'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
