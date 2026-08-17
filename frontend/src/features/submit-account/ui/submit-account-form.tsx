import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RotateCw,
  Send,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label, PrefixedInput } from '@/shared/ui'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  formatKgPhoneInput,
  isValidInstagramUsername,
  isValidKgPhone,
  normalizeInstagramUsername,
  filterInstagramInput,
  normalizeKgPhone,
  normalizePin,
  parsePin,
  PIN_DIGITS,
  pinProblemMessage,
  formatBirthDate,
} from '@/shared/lib'
import {
  submissionConflictCode,
  useCreateSubmission,
  useRequestCode,
  useVerifyCode,
  useSubmissionStatus,
  type CreateSubmissionPayload,
  type CreateSubmissionResult,
  type SubmissionConflictCode,
} from '@/entities/submission'

// Bio-code verification is temporarily disabled — applicants submit straight to
// moderation. Set to `true` to re-enable the verification flow (also re-gate the
// public POST /submissions endpoint on the backend if spam protection is needed).
const VERIFICATION_ENABLED: boolean = false

const CODE_TTL_MS = 5 * 60 * 1000
const RESEND_COOLDOWN_MS = 30 * 1000

// Draft is persisted so a mobile applicant can leave to Instagram to check their
// username and come back without losing typed-in fields (the tab is often purged
// and reloaded on return). Cleared on successful submission.
// v3: the typed Telegram field was removed (identity is now captured via the bot
// deep-link handshake), so the key is bumped to avoid loading a stale-shaped draft.
// v4: the date-of-birth field is gone — it is read out of the ПИН.
const DRAFT_KEY = 'control-like:submit-account-draft-v4'

type FormDraft = {
  fullName: string
  whatsapp: string
  pssiName: string
  position: string
  pin: string
  instagram: string
}

const EMPTY_DRAFT: FormDraft = {
  fullName: '',
  whatsapp: '',
  pssiName: '',
  position: '',
  pin: '',
  instagram: '',
}

function loadDraft(): FormDraft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return EMPTY_DRAFT
    const parsed = JSON.parse(raw) as Partial<FormDraft>
    return { ...EMPTY_DRAFT, ...parsed }
  } catch {
    // Storage unavailable (private mode) or corrupt JSON — start with an empty form.
    return EMPTY_DRAFT
  }
}

function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // Storage unavailable — nothing to clear.
  }
}

// Maps the submission endpoints' status codes to localized copy. A 409 that
// carries a known conflict code is handled by `AlreadyAppliedNotice` instead —
// only the bare 409 (unexpected shape) falls through to this text.
function requestErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (submissionConflictCode(error) === 'INSTAGRAM_TAKEN')
      return 'Этот Instagram уже занят другим сотрудником. Укажите свой.'
    if (error.status === 409) return 'Заявка с такими данными уже есть.'
    if (error.status === 404) return 'Аккаунт Instagram с таким username не найден.'
    if (error.status === 429) return 'Слишком много попыток. Попробуй позже.'
  }
  return error.message
}

export function SubmitAccountForm({ onSuccess }: { onSuccess: () => void }) {
  const requestCode = useRequestCode()
  const createSubmission = useCreateSubmission()
  const [step, setStep] = useState<'form' | 'code'>('form')
  const [issued, setIssued] = useState<{ code: string; sentAt: number } | null>(
    null,
  )

  // Set once the form is submitted: the Telegram deep link + poll token that drive
  // the "confirm in Telegram" step.
  const [handshake, setHandshake] = useState<CreateSubmissionResult | null>(null)

  const [form, setForm] = useState<FormDraft>(loadDraft)
  const { fullName, whatsapp, pssiName, position, pin, instagram } = form

  const update =
    (field: keyof FormDraft) => (e: ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [field]: e.target.value }))

  // Sets a field to an already-filtered value (used for PIN digits and the
  // latin-only Instagram username).
  const setField = (field: keyof FormDraft, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }))

  // WhatsApp is auto-formatted to "+996 XXX XXX XXX" as the user types so the
  // country code and grouping are enforced at input time, not just on submit.
  const updateWhatsapp = (e: ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, whatsapp: formatKgPhoneInput(e.target.value) }))

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form))
    } catch {
      // Storage unavailable — draft persistence is best-effort.
    }
  }, [form])

  function handleSuccess() {
    clearDraft()
    onSuccess()
  }

  const whatsappValid = isValidKgPhone(whatsapp)
  const whatsappTouched = whatsapp.trim().length > 0
  const instagramValid = isValidInstagramUsername(instagram)
  const instagramTouched = instagram.trim().length > 0
  // The ПИН carries the date of birth, so it is parsed rather than merely
  // counted: the applicant sees the date the server will store, and a typo in
  // the middle of the number is caught here instead of by an admin later.
  const parsedPin = parsePin(pin)
  const pinTouched = pin.trim().length > 0

  const canSubmit =
    fullName.trim().length > 0 &&
    pssiName.trim().length > 0 &&
    position.trim().length > 0 &&
    parsedPin.ok &&
    whatsappValid &&
    instagramValid

  const username = normalizeInstagramUsername(instagram)
  const payload: CreateSubmissionPayload = {
    fullName: fullName.trim(),
    whatsapp: normalizeKgPhone(whatsapp),
    pssiName: pssiName.trim(),
    position: position.trim(),
    pin: normalizePin(pin),
    instagramUsername: username,
  }

  function sendCode() {
    requestCode.mutate(payload, {
      onSuccess: (result) => {
        setIssued({ code: result.code, sentAt: Date.now() })
        setStep('code')
      },
    })
  }

  function onFormSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    if (VERIFICATION_ENABLED) {
      sendCode()
    } else {
      createSubmission.mutate(payload, {
        onSuccess: (result) => {
          // Clear the draft now; the applicant moves on to confirm in Telegram.
          clearDraft()
          setHandshake(result)
        },
      })
    }
  }

  const submitPending = VERIFICATION_ENABLED
    ? requestCode.isPending
    : createSubmission.isPending
  const submitError = VERIFICATION_ENABLED
    ? requestCode.error
    : createSubmission.error

  if (handshake) {
    return (
      <TelegramStep
        telegramLink={handshake.telegramLink}
        token={handshake.token}
        onConfirmed={onSuccess}
      />
    )
  }

  // The person already has a request (or an account): reassure them instead of
  // showing a failure — there is genuinely nothing left for them to do.
  const conflict = submissionConflictCode(submitError)
  if (conflict === 'ALREADY_SUBMITTED' || conflict === 'ALREADY_REGISTERED') {
    return (
      <AlreadyAppliedNotice
        code={conflict}
        onBack={() => {
          createSubmission.reset()
          requestCode.reset()
        }}
      />
    )
  }

  if (VERIFICATION_ENABLED && step === 'code' && issued) {
    return (
      <CodeStep
        key={issued.sentAt}
        username={username}
        code={issued.code}
        codeSentAt={issued.sentAt}
        requestPending={requestCode.isPending}
        requestError={requestErrorMessage(requestCode.error)}
        onResend={sendCode}
        onVerified={handleSuccess}
        onBack={() => setStep('form')}
      />
    )
  }

  const errorMessage = requestErrorMessage(submitError)

  return (
    <form className="flex flex-col gap-4" onSubmit={onFormSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="fullName">ФИО</Label>
        <Input
          id="fullName"
          value={fullName}
          onChange={update('fullName')}
          placeholder="Иван Иванов"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="whatsapp">WhatsApp</Label>
        <Input
          id="whatsapp"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={whatsapp}
          onChange={updateWhatsapp}
          placeholder="+996 XXX XXX XXX"
          aria-invalid={whatsappTouched && !whatsappValid}
        />
        {whatsappTouched && !whatsappValid ? (
          <p className="text-sm text-destructive">
            Введи номер в формате +996 XXX XXX XXX.
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pssiName">Название ПССИ</Label>
        <ConfigOptionSelect
          id="pssiName"
          category="subdivision"
          value={pssiName}
          onChange={(value) => setField('pssiName', value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="position">Должность</Label>
        <ConfigOptionSelect
          id="position"
          category="position"
          value={position}
          onChange={(value) => setField('position', value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pin">ПИН</Label>
        <Input
          id="pin"
          inputMode="numeric"
          value={pin}
          onChange={(e) =>
            setField('pin', e.target.value.replace(/\D/g, '').slice(0, PIN_DIGITS))
          }
          placeholder="14 цифр"
          aria-invalid={pinTouched && !parsedPin.ok}
        />
        {pinTouched && !parsedPin.ok ? (
          <p className="text-sm text-destructive">
            {pinProblemMessage(parsedPin.problem)}
          </p>
        ) : null}
        {parsedPin.ok ? (
          <p className="text-sm text-muted-foreground">
            {`Дата рождения: ${formatBirthDate(parsedPin.birthDate)}`}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="instagram">Instagram</Label>
        <PrefixedInput
          id="instagram"
          prefix="@"
          value={instagram}
          onChange={(e) => setField('instagram', filterInstagramInput(e.target.value))}
          placeholder="username"
          aria-invalid={instagramTouched && !instagramValid}
        />
        {instagramTouched && !instagramValid ? (
          <p className="text-sm text-destructive">
            Неверный username Instagram.
          </p>
        ) : null}
      </div>

      {VERIFICATION_ENABLED ? (
        <p className="text-xs text-muted-foreground">
          После отправки нужно подтвердить аккаунт — добавить код в описание
          профиля.
        </p>
      ) : null}

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {errorMessage}
        </div>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={submitPending || !canSubmit}
      >
        <Send />
        {VERIFICATION_ENABLED
          ? submitPending
            ? 'Отправляю код…'
            : 'Получить код'
          : submitPending
            ? 'Отправляю…'
            : 'Отправить заявку'}
      </Button>
    </form>
  )
}

// Shown when the ПИН already has a request or an account. Deliberately styled as
// good news, not as an error: the applicant did everything right, they simply did
// it twice.
function AlreadyAppliedNotice({
  code,
  onBack,
}: {
  code: Exclude<SubmissionConflictCode, 'INSTAGRAM_TAKEN'>
  onBack: () => void
}) {
  const registered = code === 'ALREADY_REGISTERED'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <CheckCircle2 className="size-9 text-primary" />
        <p className="font-medium">
          {registered ? 'Вы уже зарегистрированы' : 'Вы уже подали заявку'}
        </p>
        <p className="text-sm text-muted-foreground">
          {registered
            ? 'Аккаунт с вашим ПИН уже добавлен в систему. Подавать заявку заново не нужно — просто войдите на сайте. Если не помните пароль, обратитесь к администратору.'
            : 'Ничего делать не нужно. Ваша заявка уже у администратора — он проверит её и добавит вас в систему.'}
        </p>
      </div>

      {registered ? (
        <Button asChild className="w-full">
          <Link to="/login">Войти</Link>
        </Button>
      ) : null}

      <Button type="button" variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft />
        Вернуться к форме
      </Button>
    </div>
  )
}

// After the form is submitted, the applicant confirms ownership by opening the
// Telegram bot (deep link) and pressing Start. This step polls the handshake
// status and advances to the success screen once the bot has captured them.
function TelegramStep({
  telegramLink,
  token,
  onConfirmed,
}: {
  telegramLink: string
  token: string
  onConfirmed: () => void
}) {
  const { data } = useSubmissionStatus(token)
  const status = data?.status
  const confirmed = useRef(false)

  useEffect(() => {
    if (status === 'pending' && !confirmed.current) {
      confirmed.current = true
      onConfirmed()
    }
  }, [status, onConfirmed])

  // Admin acted before the applicant returned — stop the spinner, show a note.
  if (status === 'rejected' || status === 'approved') {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <ShieldCheck className="size-9 text-primary" />
        <p className="font-medium">Заявка обработана</p>
        <p className="text-sm text-muted-foreground">
          Ваша заявка уже рассмотрена администратором.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <Send className="size-9 text-primary" />
        <p className="font-medium">Подтвердите заявку в Telegram</p>
        <p className="text-sm text-muted-foreground">
          Откройте нашего бота и нажмите «Start» — так мы свяжем заявку с вашим
          Telegram. После этого администратор проверит и добавит аккаунт.
        </p>
      </div>

      <Button asChild className="w-full">
        <a href={telegramLink} target="_blank" rel="noopener noreferrer">
          <Send />
          Открыть Telegram
        </a>
      </Button>

      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Ожидаем подтверждения…
      </div>
    </div>
  )
}

function formatMMSS(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

function verifyErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (error.status === 400)
      return 'Код не найден в описании профиля. Проверь и попробуй снова.'
    if (error.status === 410) return 'Срок действия кода истёк.'
    if (error.status === 429) return 'Слишком много попыток проверки. Попробуй позже.'
    if (error.status === 404) return 'Активной заявки нет. Начни заново.'
  }
  return error.message
}

function CodeStep({
  username,
  code,
  codeSentAt,
  requestPending,
  requestError,
  onResend,
  onVerified,
  onBack,
}: {
  username: string
  code: string
  codeSentAt: number
  requestPending: boolean
  requestError: string | null
  onResend: () => void
  onVerified: () => void
  onBack: () => void
}) {
  const verifyCode = useVerifyCode()
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const remaining = codeSentAt + CODE_TTL_MS - now
  const expired = remaining <= 0
  const resendIn = codeSentAt + RESEND_COOLDOWN_MS - now
  const canResend = resendIn <= 0 && !requestPending

  function copyCode() {
    void navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  }

  function onCheck() {
    if (expired) return
    verifyCode.mutate({ instagramUsername: username }, { onSuccess: onVerified })
  }

  const errorMessage = expired
    ? 'Срок действия кода истёк.'
    : (verifyErrorMessage(verifyCode.error) ?? requestError)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <ShieldCheck className="size-9 text-primary" />
        <p className="font-medium">Подтверди, что это твой аккаунт</p>
        <p className="text-sm text-muted-foreground">
          {`Добавь код в описание профиля @${username}.`}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
        <code className="text-lg font-semibold tracking-[0.3em]">{code}</code>
        <Button type="button" variant="ghost" size="sm" onClick={copyCode}>
          {copied ? <Check /> : <Copy />}
          {copied ? 'Скопировано' : 'Копировать'}
        </Button>
      </div>

      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Открой профиль Instagram и нажми «Редактировать профиль».</li>
        <li>Вставь код в описание профиля и сохрани.</li>
        <li>Вернись сюда и нажми «Проверить».</li>
      </ol>

      <p className="text-center text-xs text-muted-foreground">
        {expired
          ? 'Срок действия кода истёк. Отправь код заново.'
          : `Код действует ещё ${formatMMSS(remaining)}`}
      </p>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {errorMessage}
        </div>
      ) : null}

      <Button
        type="button"
        className="w-full"
        onClick={onCheck}
        disabled={verifyCode.isPending || expired}
      >
        <ShieldCheck />
        {verifyCode.isPending ? 'Проверяю…' : 'Проверить'}
      </Button>

      <div className="flex items-center justify-between text-sm">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          Изменить данные
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onResend}
          disabled={!canResend}
        >
          <RotateCw className={requestPending ? 'animate-spin' : undefined} />
          {canResend
            ? 'Отправить код заново'
            : `Повторить через ${formatMMSS(Math.max(0, resendIn))}`}
        </Button>
      </div>
    </div>
  )
}
