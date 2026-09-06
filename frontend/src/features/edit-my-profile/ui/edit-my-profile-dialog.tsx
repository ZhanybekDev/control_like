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
import {
  secondmentProblem,
  useUpdateMyAccount,
  type Account,
} from '@/entities/account'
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
  const [secondedTo, setSecondedTo] = useState('')
  const [secondedFrom, setSecondedFrom] = useState('')
  const [secondedUntil, setSecondedUntil] = useState('')

  // Поля наполняются при каждом открытии: прошлая отмена или обновление данных
  // в фоне иначе оставили бы устаревшие значения.
  function openDialog(): void {
    setFullName(account.fullName ?? '')
    setPssiName(account.pssiName)
    setPosition(account.position ?? '')
    setPin(formatPinInput(account.pin ?? ''))
    setBirthDate(account.birthDate ?? '')
    setPhone(formatKgPhoneInput(account.phone))
    setSecondedTo(account.secondedTo ?? '')
    setSecondedFrom(account.secondedFrom ?? '')
    setSecondedUntil(account.secondedUntil ?? '')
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
  // Правило одно на обе формы и зеркалит серверное: показать отказ до отправки
  // честнее, чем после.
  const secondmentProblemText = secondmentProblem({
    pssiName,
    secondedTo,
    secondedFrom,
    secondedUntil,
  })
    const canSave =
    pssiValid &&
    phoneValid &&
    pinValid &&
    birthDateValid &&
    secondmentProblemText === null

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
        // `null` снимает командировку: пустое поле на форме — это команда
        // вернуться в свой район, а не «оставить как было».
        secondedTo: secondedTo.trim() || null,
        secondedFrom: secondedTo.trim() ? secondedFrom || null : null,
        secondedUntil: secondedTo.trim() ? secondedUntil || null : null,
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

          {/* Командировку сотрудник оформляет себе сам: кадровик не всегда
              рядом, а работать в другом районе человек начинает сегодня.
              Родное подразделение выше при этом не меняется. */}
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="my-seconded-to">Откомандирован в</Label>
              {secondedTo.trim() !== '' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSecondedTo('')
                    setSecondedFrom('')
                    setSecondedUntil('')
                  }}
                >
                  Вернуть в своё
                </Button>
              ) : null}
            </div>
            <ConfigOptionSelect
              id="my-seconded-to"
              category="subdivision"
              value={secondedTo}
              onChange={setSecondedTo}
              ariaLabel="Район командировки"
              placeholder="Не откомандирован"
              invalid={secondmentProblemText !== null}
            />
            {secondedTo.trim() !== '' ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="my-seconded-from">С какого дня</Label>
                  <DatePicker
                    id="my-seconded-from"
                    className="w-full"
                    allowEmpty
                    ariaLabel="Дата отъезда"
                    value={secondedFrom}
                    onChange={setSecondedFrom}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="my-seconded-until">По какой день</Label>
                  <DatePicker
                    id="my-seconded-until"
                    className="w-full"
                    allowEmpty
                    ariaLabel="Дата возвращения"
                    value={secondedUntil}
                    onChange={setSecondedUntil}
                  />
                </div>
              </div>
            ) : null}
            <FieldError
              show={secondmentProblemText !== null}
              text={secondmentProblemText ?? ''}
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
