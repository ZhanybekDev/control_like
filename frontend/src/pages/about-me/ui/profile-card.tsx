import { type ReactNode, useState } from 'react'
import { Check, Pencil, TriangleAlert, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import {
  Button,
  DatePicker,
  Input,
} from '@/shared/ui'
import { ConfigOptionSelect } from '@/entities/config-option'
import { ChangePasswordButton } from '@/features/change-password'
import {
  formatKgPhoneInput,
  isValidKgPhone,
  normalizeKgPhone,
  pinProblemMessage,
  pinProblemOf,
  normalizePin,
  isValidBirthDate,
  normalizeBirthDate,
  formatBirthDate,
} from '@/shared/lib'
import { useUpdateMyAccount, type Account } from '@/entities/account'
import { ConnectTelegramButton } from '@/features/connect-telegram'

const DASH = '—'

function saveErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError && error.status === 404) {
    return 'Профиль не привязан к аккаунту.'
  }
  return error.message
}

// One grid cell: label on top, value (static text or an input) below. Edit mode
// keeps the exact same grid — only the editable cells swap their text for an
// input, so the layout never shifts.
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-card px-6 py-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  )
}

function FieldError({ show, text }: { show: boolean; text: string }) {
  if (!show) return null
  return <p className="mt-1 text-sm font-normal text-destructive">{text}</p>
}

// The account profile shown on the main page. View and edit share one grid: the
// six safe personal fields become inputs in place; identity / role / status stay
// read-only. Photo is not editable here.
export function ProfileCard({
  account,
  roleLabel,
  joinedAtLabel,
}: {
  account: Account
  roleLabel: string
  joinedAtLabel: string
}) {
  const update = useUpdateMyAccount()
  const [editing, setEditing] = useState(false)
  const [fullName, setFullName] = useState('')
  const [pssiName, setPssiName] = useState('')
  const [position, setPosition] = useState('')
  const [pin, setPin] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [phone, setPhone] = useState('')

  function startEdit() {
    // Seed the inputs from the current account each time edit opens, so a prior
    // cancel or a background refetch can't leave stale values.
    setFullName(account.fullName ?? '')
    setPssiName(account.pssiName)
    setPosition(account.position ?? '')
    setPin(account.pin ?? '')
    setBirthDate(account.birthDate ?? '')
    setPhone(formatKgPhoneInput(account.phone))
    update.reset()
    setEditing(true)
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

  function save() {
    if (!canSave) return
    update.mutate(
      {
        fullName: fullName.trim() || undefined,
        pssiName: pssiName.trim(),
        position: position.trim() || undefined,
        pin: pin.trim() ? normalizePin(pin) : undefined,
        birthDate: birthDate.trim() ? normalizeBirthDate(birthDate) : undefined,
        phone: normalizeKgPhone(phone),
      },
      { onSuccess: () => setEditing(false) },
    )
  }

  const errorMessage = saveErrorMessage(update.error)

  return (
    <>
      <dl className="grid grid-cols-1 gap-px bg-border/60 sm:grid-cols-2">
        <Field label="ФИО">
          {editing ? (
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Иван Иванов"
              aria-label="ФИО"
            />
          ) : (
            account.fullName || DASH
          )}
        </Field>

        <Field label="Instagram">{`@${account.username}`}</Field>

        <Field label="Название ПССИ">
          {editing ? (
            <>
              <ConfigOptionSelect
                category="subdivision"
                value={pssiName}
                onChange={setPssiName}
                ariaLabel="Название ПССИ"
                invalid={!pssiValid}
              />
              <FieldError show={!pssiValid} text="Укажите название ПССИ." />
            </>
          ) : (
            account.pssiName
          )}
        </Field>

        <Field label="Должность">
          {editing ? (
            <ConfigOptionSelect
              category="position"
              value={position}
              onChange={setPosition}
              ariaLabel="Должность"
            />
          ) : (
            account.position || DASH
          )}
        </Field>

        <Field label="ПИН">
          {editing ? (
            <>
              <Input
                value={pin}
                inputMode="numeric"
                onChange={(e) =>
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 14))
                }
                placeholder="14 цифр"
                aria-label="ПИН"
                aria-invalid={!pinValid}
              />
              <FieldError
                show={pinProblem !== null}
                text={pinProblem ? pinProblemMessage(pinProblem) : ''}
              />
            </>
          ) : (
            account.pin || DASH
          )}
        </Field>

        <Field label="Дата рождения">
          {editing ? (
            <DatePicker
              className="w-full"
              allowEmpty
              ariaLabel="Дата рождения"
              invalid={birthDate.length > 0 && !birthDateValid}
              value={birthDate}
              onChange={setBirthDate}
            />
          ) : account.birthDate ? (
            formatBirthDate(account.birthDate)
          ) : (
            DASH
          )}
        </Field>

        <Field label="WhatsApp">
          {editing ? (
            <>
              <Input
                value={phone}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                onChange={(e) => setPhone(formatKgPhoneInput(e.target.value))}
                placeholder="+996 XXX XXX XXX"
                aria-label="WhatsApp"
                aria-invalid={!phoneValid}
              />
              <FieldError
                show={!phoneValid}
                text="Введи номер в формате +996 XXX XXX XXX."
              />
            </>
          ) : (
            account.phone
          )}
        </Field>

        <Field label="Telegram">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {/* Привязка — это чат, а не хэндл: @username в Telegram
                необязателен, и у привязанного сотрудника его часто нет. Показывай
                мы только хэндл, человек читал бы «—» после успешной привязки. */}
            <span>
              {account.telegramUsername
                ? `@${account.telegramUsername}`
                : account.telegramChatId
                  ? 'Привязан'
                  : DASH}
            </span>
            {/* Единственный способ задать или сменить Telegram: поле здесь
                read-only, а хэндл и чат записывает сам бот. Ссылка
                персональная — в ней токен, поэтому «Старт» доводит до привязки
                и у администраторов, которым обычный /start отвечает справкой. */}
            <ConnectTelegramButton
              personal
              label={
                account.telegramChatId ? 'Изменить через бота' : 'Подключить'
              }
            />
            <p className="w-full text-sm font-normal text-muted-foreground">
              Нажмите кнопку и в боте нажмите «Старт» — этот Telegram
              привяжется к вашему профилю сам, ничего вводить не нужно.
            </p>
          </div>
        </Field>

        <Field label="Роль">{roleLabel}</Field>
        <Field label="В системе с">{joinedAtLabel}</Field>
      </dl>

      {editing && errorMessage ? (
        <div className="mx-6 mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {errorMessage}
        </div>
      ) : null}

      <div className="flex justify-end gap-2 px-6 py-4">
        {editing ? (
          <>
            <Button
              size="sm"
              onClick={save}
              disabled={update.isPending || !canSave}
            >
              <Check />
              {update.isPending ? 'Сохраняю…' : 'Сохранить'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setEditing(false)}
              disabled={update.isPending}
            >
              <X />
              Отмена
            </Button>
          </>
        ) : (
          <>
            <ChangePasswordButton />
            <Button size="sm" variant="outline" onClick={startEdit}>
              <Pencil />
              Редактировать
            </Button>
          </>
        )}
      </div>
    </>
  )
}
