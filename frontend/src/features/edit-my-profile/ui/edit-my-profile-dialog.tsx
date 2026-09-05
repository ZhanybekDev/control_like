import { useState, type FormEvent, type ReactNode } from 'react'
import { Loader2, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Switch,
} from '@/shared/ui'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  formatKgPhoneInput,
  formatPinInput,
  isValidBirthDate,
  isValidKgPhone,
  normalizeBirthDate,
  normalizeKgPhone,
  normalizePin,
  pinProblemMessage,
  pinProblemOf,
} from '@/shared/lib'
import { useUpdateMyAccount, type Account } from '@/entities/account'
import { MyAvatarEditor } from '@/features/edit-my-avatar'

function saveErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError && error.status === 404) {
    return 'Профиль не привязан к аккаунту.'
  }
  return error.message
}

function FieldError({ show, text }: { show: boolean; text: string }) {
  if (!show) return null
  return <p className="text-sm text-destructive">{text}</p>
}

/**
 * Правка своего профиля — в диалоге, а не прямо в карточке.
 *
 * Прежде ячейки карточки превращались в поля на месте, а кнопки управления фото
 * висели рядом с именем всегда — даже когда человек просто смотрел свою
 * страницу. Теперь карточка только показывает, а всё, что меняется, собрано в
 * одной форме: фото первым, дальше поля.
 *
 * Telegram в форму не входит: его записывает сам бот по персональной ссылке, и
 * поля для него нет ни здесь, ни в карточке.
 */
export function EditMyProfileDialog({
  account,
  trigger,
}: {
  account: Account
  trigger: ReactNode
}) {
  const update = useUpdateMyAccount()
  const [open, setOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [pssiName, setPssiName] = useState('')
  const [position, setPosition] = useState('')
  const [pin, setPin] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [phone, setPhone] = useState('')
  const [showsInstagram, setShowsInstagram] = useState(true)

  // Поля наполняются при каждом открытии: прошлая отмена или обновление данных
  // в фоне иначе оставили бы устаревшие значения.
  function openDialog(): void {
    setFullName(account.fullName ?? '')
    setPssiName(account.pssiName)
    setPosition(account.position ?? '')
    setPin(formatPinInput(account.pin ?? ''))
    setBirthDate(account.birthDate ?? '')
    setPhone(formatKgPhoneInput(account.phone))
    // Поле необязательное в ответе сервера: на create/update оно не приходит.
    // Отсутствие читается как «показывать» — таков дефолт колонки.
    setShowsInstagram(account.showsInstagram !== false)
    update.reset()
    setOpen(true)
  }

  const pssiValid = pssiName.trim().length > 0
  const phoneValid = isValidKgPhone(phone)
  // ПИН и дата рождения необязательны: пустое поле не блокирует сохранение и не
  // отправляется; формат проверяется только когда поле заполнено.
  const pinProblem = pin.trim().length === 0 ? null : pinProblemOf(pin)
  const pinValid = pinProblem === null
  const birthDateValid =
    birthDate.trim().length === 0 || isValidBirthDate(birthDate)
  const canSave = pssiValid && phoneValid && pinValid && birthDateValid

  function onSubmit(event: FormEvent): void {
    event.preventDefault()
    if (!canSave) return
    update.mutate(
      {
        fullName: fullName.trim() || undefined,
        pssiName: pssiName.trim(),
        position: position.trim() || undefined,
        pin: pin.trim() ? normalizePin(pin) : undefined,
        birthDate: birthDate.trim() ? normalizeBirthDate(birthDate) : undefined,
        phone: normalizeKgPhone(phone),
        showsInstagram,
      },
      { onSuccess: () => setOpen(false) },
    )
  }

  const errorMessage = saveErrorMessage(update.error)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? openDialog() : setOpen(false))}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Редактировать профиль</DialogTitle>
          <DialogDescription>
            Instagram-логин, Telegram и роль меняет администратор — их здесь нет.
          </DialogDescription>
        </DialogHeader>

        {/* Фото сохраняется сразу, отдельно от формы: у него свой запрос, и
            держать снимок до нажатия «Сохранить» значило бы потерять его при
            отмене. */}
        <div className="rounded-lg border p-4">
          <MyAvatarEditor account={account} />
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="my-full-name">ФИО</Label>
            <Input
              id="my-full-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Иван Иванов"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="my-pssi">Название ПССИ</Label>
            <ConfigOptionSelect
              category="subdivision"
              value={pssiName}
              onChange={setPssiName}
              ariaLabel="Название ПССИ"
              invalid={!pssiValid}
            />
            <FieldError show={!pssiValid} text="Укажите название ПССИ." />
          </div>

          <div className="space-y-2">
            <Label htmlFor="my-position">Должность</Label>
            <ConfigOptionSelect
              category="position"
              value={position}
              onChange={setPosition}
              ariaLabel="Должность"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="my-pin">ПИН</Label>
            <Input
              id="my-pin"
              value={pin}
              inputMode="numeric"
              // Тот же формат, что в мастере первого входа: группы повторяют
              // смысл ПИНа, и лишние цифры не появляются вовсе.
              onChange={(event) => setPin(formatPinInput(event.target.value))}
              placeholder="1 01 01 1991 00123"
              aria-label="ПИН"
              aria-invalid={!pinValid}
            />
            <FieldError
              show={pinProblem !== null}
              text={pinProblem ? pinProblemMessage(pinProblem) : ''}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="my-birth-date">Дата рождения</Label>
            <DatePicker
              className="w-full"
              allowEmpty
              ariaLabel="Дата рождения"
              invalid={birthDate.length > 0 && !birthDateValid}
              value={birthDate}
              onChange={setBirthDate}
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-1">
              <Label htmlFor="my-instagram-visible">
                Показывать мой Instagram
              </Label>
              <p className="text-xs text-muted-foreground">
                Выключите — и коллеги увидят только пометку, что логин скрыт.
                Администратору он остаётся виден: по нему заводится вход.
              </p>
            </div>
            <Switch
              id="my-instagram-visible"
              checked={showsInstagram}
              onCheckedChange={setShowsInstagram}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="my-phone">WhatsApp</Label>
            <Input
              id="my-phone"
              value={phone}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              onChange={(event) =>
                setPhone(formatKgPhoneInput(event.target.value))
              }
              placeholder="+996 XXX XXX XXX"
              aria-label="WhatsApp"
              aria-invalid={!phoneValid}
            />
            <FieldError
              show={!phoneValid}
              text="Введи номер в формате +996 XXX XXX XXX."
            />
          </div>

          {errorMessage !== null ? (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {errorMessage}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={update.isPending}
            >
              Отмена
            </Button>
            <Button type="submit" disabled={!canSave || update.isPending}>
              {update.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              {update.isPending ? 'Сохраняю…' : 'Сохранить'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
