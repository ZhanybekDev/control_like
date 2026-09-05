import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { KeyRound, Loader2, TriangleAlert } from 'lucide-react'
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  PasswordInput,
} from '@/shared/ui'
import {
  caretAfterDigits,
  digitsBeforeCaret,
  formatBirthDate,
  formatPinInput,
  normalizePin,
  parsePin,
  pinProblemMessage,
} from '@/shared/lib'
import {
  useCompleteSetup,
  useCurrentUser,
  type ProfileField,
} from '@/entities/session'
import { ConnectTelegramButton } from '@/features/connect-telegram'
import {
  clearSetupDraft,
  loadSetupDraft,
  saveSetupDraft,
} from '../model/setup-draft'
import { useTelegramLinkWatcher } from '../model/use-telegram-link-watcher'

const MIN_PASSWORD_LENGTH = 6
const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

// Мастер первого входа, закрыть нельзя. Спрашивает ровно то, чего не хватает:
// ПИН (без него не войти в следующий раз), постоянный пароль вместо временного,
// привязанный Telegram (через него приходят напоминания) и те поля профиля,
// которые пусты. Отложить можно только ФИО, дату рождения и должность —
// остальное держит окно закрытым.
//
// Решает, показывать ли окно, — но полей не держит: их состояние живёт в
// SetupForm, который монтируется только на время показа. Иначе форма писала бы
// черновик и тем, кому мастер не нужен (диалог висит в router-provider у всех),
// и читала бы его до того, как известно, чей он.
export function AccountSetupDialog() {
  const { data: user } = useCurrentUser()
  // Отложенные поля живут только в этой сессии: сервер о них не знает, и в
  // следующий вход мастер спросит снова.
  const [profileSkipped, setProfileSkipped] = useState(false)

  const needsPin = user?.mustSetPin === true
  const needsPassword = user?.mustChangePassword === true
  const allMissing = user?.missingProfile ?? []
  const needsTelegram = allMissing.includes('telegram')
  // Отложить можно всё, кроме Telegram: без него бот не пишет, а ради этого
  // мастер и существует.
  const missing = profileSkipped
    ? allMissing.filter((field) => field === 'telegram')
    : allMissing
  const open = needsPin || needsPassword || missing.length > 0

  // Хэндл записывает бот — событий у формы нет, поэтому она сама переспрашивает
  // сервер, пока ждёт, и перестаёт, как только привязка появилась.
  useTelegramLinkWatcher(open && needsTelegram)

  if (!open || !user) return null

  return (
    <SetupForm
      userId={user.id}
      needsPin={needsPin}
      needsPassword={needsPassword}
      needsTelegram={needsTelegram}
      missing={missing}
      onSkipProfile={() => setProfileSkipped(true)}
    />
  )
}

// Сами поля. Монтируется только пока окно показывается, поэтому черновик
// читается ровно один раз и уже зная владельца.
function SetupForm({
  userId,
  needsPin,
  needsPassword,
  needsTelegram,
  missing,
  onSkipProfile,
}: {
  userId: number
  needsPin: boolean
  needsPassword: boolean
  needsTelegram: boolean
  missing: readonly ProfileField[]
  onSkipProfile: () => void
}) {
  const setup = useCompleteSetup()

  // Черновик читается при создании состояния: сброс в эффекте показал бы пустые
  // поля на один кадр после возвращения из Telegram.
  const [draft] = useState(() => loadSetupDraft(userId))
  const [pin, setPin] = useState(() => draft.pin ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [profile, setProfile] = useState<Record<ProfileField, string>>(() => ({
    fullName: draft.fullName ?? '',
    birthDate: draft.birthDate ?? '',
    position: draft.position ?? '',
    telegram: '',
  }))

  // Возвращение из Telegram на телефоне часто означает перезагрузку вкладки.
  // Пароли сюда не попадают — см. setup-draft.ts.
  useEffect(() => {
    saveSetupDraft(userId, {
      pin,
      fullName: profile.fullName,
      birthDate: profile.birthDate,
      position: profile.position,
    })
  }, [userId, pin, profile.fullName, profile.birthDate, profile.position])

  // Форматирование контролируемого поля сбрасывает каретку в конец, из-за чего
  // третью цифру из четырнадцати нельзя исправить, не стерев хвост. Позиция
  // восстанавливается по числу цифр перед кареткой — оно переживает сдвиг
  // пробелов, в отличие от смещения в символах.
  const pinRef = useRef<HTMLInputElement>(null)
  const pinCaret = useRef<number | null>(null)
  useLayoutEffect(() => {
    const caret = pinCaret.current
    if (caret === null || !pinRef.current) return
    pinCaret.current = null
    pinRef.current.setSelectionRange(caret, caret)
  }, [pin])

  const onPinChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const typed = event.target.value
    const digits = digitsBeforeCaret(typed, event.target.selectionStart ?? typed.length)
    const formatted = formatPinInput(typed)
    pinCaret.current = caretAfterDigits(formatted, digits)
    setPin(formatted)
  }

  const set = (field: ProfileField, value: string) =>
    setProfile((prev) => ({ ...prev, [field]: value }))

  // ПИН разбирается, а не пересчитывается: цифры 2–9 — это дата рождения, и
  // сотрудник видит её тут же. Пока ПИН спрашивается, отдельного поля даты нет —
  // два источника одной даты разошлись бы, и неизвестно, какой из них верный.
  const parsedPin = parsePin(pin)
  const pinOk = !needsPin || parsedPin.ok
  const asksBirthDate = missing.includes('birthDate') && !needsPin
  const passwordOk =
    !needsPassword ||
    (password.length >= MIN_PASSWORD_LENGTH && password === confirm)
  // Пустое поле профиля допустимо (его отложили), набранное «наполовину» — нет.
  const profileOk = missing.every((field) => {
    const value = profile[field]
    if (value.length === 0) return true
    // Скрытое поле даты не держит кнопку: значение могло остаться в черновике с
    // прошлого раза, когда ПИН ещё не спрашивали.
    if (field === 'birthDate') return !asksBirthDate || BIRTH_DATE_REGEX.test(value)
    return true
  })
  const canSubmit =
    pinOk && passwordOk && profileOk && !needsTelegram && !setup.isPending

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    // Telegram сюда не попадает: его нельзя ввести, его записывает бот.
    const filled: Partial<Record<ProfileField, string>> = {}
    for (const field of missing) {
      if (field === 'telegram') continue
      // Дату рождения при заданном ПИНе выводит сервер из самого ПИНа. Из
      // черновика тут могло остаться введённое руками значение — отправив его,
      // мы бы записали дату, противоречащую ПИНу.
      if (field === 'birthDate' && !asksBirthDate) continue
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
      onSkipProfile()
      return
    }

    // Отметка «отложил» ставится только после успеха: если сохранение упадёт
    // (например, ПИН занят), поля не должны исчезнуть на второй попытке. По той
    // же причине черновик стирается здесь, а не при отправке.
    setup.mutate(payload, {
      onSuccess: () => {
        clearSetupDraft()
        onSkipProfile()
      },
    })
  }

  const nothingRequired = !needsPin && !needsPassword && !needsTelegram

  return (
    <Dialog open onOpenChange={() => {}}>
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
              ? 'Вы вошли по временному ПИНу. Укажите настоящий и заполните недостающие данные — дальше входить нужно по нему.'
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
                placeholder="1 01 01 1991 00123"
                ref={pinRef}
                value={pin}
                onChange={onPinChange}
                aria-invalid={pin.length > 0 && !parsedPin.ok}
              />
              {pin.length > 0 && !parsedPin.ok ? (
                <p className="text-xs text-destructive">
                  {pinProblemMessage(parsedPin.problem)}
                </p>
              ) : null}
              {parsedPin.ok ? (
                <p className="text-xs text-muted-foreground">
                  {`Дата рождения: ${formatBirthDate(parsedPin.birthDate)}`}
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

          {asksBirthDate ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-birth-date">Дата рождения</Label>
              <DatePicker
                id="setup-birth-date"
                className="w-full"
                allowEmpty
                value={profile.birthDate}
                onChange={(next) => set('birthDate', next)}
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

          {missing.includes('telegram') ? (
            <div className="space-y-1.5">
              <Label>Telegram</Label>
              {/* Поля для ввода нет: хэндл и чат записывает сам бот по «Старт».
                  Введённый руками ник расходился бы с настоящим, а чат — то,
                  без чего напоминания не доходят, — всё равно не появился бы. */}
              <p className="text-xs text-muted-foreground">
                Нужен, чтобы бот присылал напоминания. Нажмите кнопку и в боте
                нажмите «Старт» — Telegram привяжется сам, ничего вводить не
                нужно.
              </p>
              <ConnectTelegramButton personal className="w-fit" />
              {/* Кнопка «Сохранить» заблокирована, пока бот не отозвался.
                  Без этой строки неактивная кнопка читается как поломка. */}
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                Жду привязки: как только бот запишет Telegram, поле заполнится
                само.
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
