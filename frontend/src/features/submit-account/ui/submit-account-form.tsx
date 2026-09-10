import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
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
import { Button, Input, Label, PasswordInput, PrefixedInput } from '@/shared/ui'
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

// Та же планка, что у мастера первого входа и у бэкенда (CreateSubmissionDto).
const MIN_PASSWORD_LENGTH = 6

const CODE_TTL_MS = 5 * 60 * 1000
const RESEND_COOLDOWN_MS = 30 * 1000

// Draft is persisted so a mobile applicant can leave to Instagram to check their
// username and come back without losing typed-in fields (the tab is often purged
// and reloaded on return). Cleared on successful submission.
// v3: the typed Telegram field was removed (identity is now captured via the bot
// deep-link handshake), so the key is bumped to avoid loading a stale-shaped draft.
// v4: the date-of-birth field is gone — it is read out of the ПИН.
const DRAFT_KEY = 'control-like:submit-account-draft-v4'

// Пароль в черновик не входит намеренно: черновик лежит в localStorage до
// отправки, и оставлять там пароль ради удобства возврата с Instagram незачем.
// Поэтому он живёт отдельным состоянием и переживает только текущий рендер.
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
function requestErrorMessage(error: Error | null, t: TFunction): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (submissionConflictCode(error) === 'INSTAGRAM_TAKEN')
      return t('register.instagramTaken')
    if (error.status === 409) return t('register.duplicate')
    if (error.status === 404) return t('register.instagramNotFound')
    if (error.status === 429) return t('register.tooManyAttempts')
  }
  return error.message
}

export function SubmitAccountForm({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useTranslation()
  const requestCode = useRequestCode()
  const createSubmission = useCreateSubmission()
  const [step, setStep] = useState<'form' | 'code'>('form')
  const [issued, setIssued] = useState<{ code: string; sentAt: number } | null>(
    null,
  )

  // Set once the form is submitted: the Telegram deep link + poll token that drive
  // the "confirm in Telegram" step. `tabOpened` говорит, удалось ли увести
  // человека в бота самим фактом отправки — если нет, шаг покажет кнопку.
  const [handshake, setHandshake] = useState<
    (CreateSubmissionResult & { tabOpened: boolean }) | null
  >(null)

  const [form, setForm] = useState<FormDraft>(loadDraft)
  const [password, setPassword] = useState('')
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

  // Пароль не подрезается по краям: пробел внутри него значащий, и обрежь мы
  // его здесь, человек не смог бы войти тем, что видел при наборе.
  const passwordValid = password.length >= MIN_PASSWORD_LENGTH
  const passwordTouched = password.length > 0

  const canSubmit =
    fullName.trim().length > 0 &&
    pssiName.trim().length > 0 &&
    position.trim().length > 0 &&
    parsedPin.ok &&
    whatsappValid &&
    instagramValid &&
    passwordValid

  const username = normalizeInstagramUsername(instagram)
  const payload: CreateSubmissionPayload = {
    fullName: fullName.trim(),
    whatsapp: normalizeKgPhone(whatsapp),
    pssiName: pssiName.trim(),
    position: position.trim(),
    pin: normalizePin(pin),
    password,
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
      return
    }

    // Вкладка открывается здесь, внутри обработчика клика, и только потом
    // уходит запрос: открытая после ответа сервера, она уже не связана с
    // действием человека, и блокировщик всплывающих окон её закрывает. Адреса
    // ещё нет — он придёт с ответом, поэтому вкладка пока пустая.
    const telegramTab = window.open('', '_blank')

    createSubmission.mutate(payload, {
      onSuccess: (result) => {
        // Черновик больше не нужен: дальше человек подтверждает личность в
        // Telegram, а сюда возвращается уже к состоянию ожидания.
        clearDraft()
        // Вкладку могли и закрыть, пока шёл запрос. Тогда переходить человеку
        // нечем, и `tabOpened` обязан это признать — иначе он останется перед
        // ожиданием без единого способа открыть бота.
        const opened = telegramTab !== null && !telegramTab.closed
        if (opened) {
          telegramTab.location.replace(result.telegramLink)
        }
        setHandshake({ ...result, tabOpened: opened })
      },
      onError: () => {
        // Заявка не ушла — пустая вкладка на экране только собьёт с толку.
        telegramTab?.close()
      },
    })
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
        tabOpened={handshake.tabOpened}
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
        requestError={requestErrorMessage(requestCode.error, t)}
        onResend={sendCode}
        onVerified={handleSuccess}
        onBack={() => setStep('form')}
      />
    )
  }

  const errorMessage = requestErrorMessage(submitError, t)

  return (
    <form className="flex flex-col gap-4" onSubmit={onFormSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="fullName">{t('fields.fio')}</Label>
        <Input
          id="fullName"
          value={fullName}
          onChange={update('fullName')}
          placeholder={t('register.namePlaceholder')}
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
            {t('register.phoneFormat')}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pssiName">{t('fields.pssiName')}</Label>
        <ConfigOptionSelect
          id="pssiName"
          category="subdivision"
          value={pssiName}
          onChange={(value) => setField('pssiName', value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="position">{t('fields.position')}</Label>
        <ConfigOptionSelect
          id="position"
          category="position"
          value={position}
          onChange={(value) => setField('position', value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pin">{t('fields.pin')}</Label>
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
            {t('register.badInstagram')}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">{t('register.passwordLabel')}</Label>
        <PasswordInput
          id="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          aria-invalid={passwordTouched && !passwordValid}
        />
        {passwordTouched && !passwordValid ? (
          <p className="text-sm text-destructive">
            {t('register.passwordTooShort')}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('register.passwordHint')}
          </p>
        )}
      </div>

      {VERIFICATION_ENABLED ? (
        <p className="text-xs text-muted-foreground">
          {t('register.confirmHint')}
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
            ? t('register.sendingCode')
            : t('register.getCode')
          : submitPending
            ? t('register.sending')
            : t('login.apply')}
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
  const { t } = useTranslation()
  const registered = code === 'ALREADY_REGISTERED'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <CheckCircle2 className="size-9 text-primary" />
        <p className="font-medium">
          {registered ? t('register.alreadyRegistered') : t('register.alreadyApplied')}
        </p>
        <p className="text-sm text-muted-foreground">
          {registered
            ? t('register.alreadyRegisteredHint')
            : t('register.alreadyAppliedHint')}
        </p>
      </div>

      {registered ? (
        <Button asChild className="w-full">
          <Link to="/login">{t('login.submit')}</Link>
        </Button>
      ) : null}

      <Button type="button" variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft />
        {t('register.backToForm')}
      </Button>
    </div>
  )
}

// Бот открывается самой отправкой формы — отдельного шага «нажми, чтобы
// перейти» нет. Здесь человек только ждёт: экран опрашивает статус и уходит
// дальше, как только бот его поймал.
//
// Кнопка остаётся ровно на один случай — браузер не дал открыть вкладку. Тогда
// перейти больше нечем, и без неё человек застрял бы перед вечным ожиданием.
function TelegramStep({
  telegramLink,
  token,
  tabOpened,
  onConfirmed,
}: {
  telegramLink: string
  token: string
  tabOpened: boolean
  onConfirmed: () => void
}) {
  const { t } = useTranslation()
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
        <p className="font-medium">{t('register.zayavkaObrabotana')}</p>
        <p className="text-sm text-muted-foreground">
          {t('register.alreadyReviewed')}
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <Send className="size-9 text-primary" />
        <p className="font-medium">{t('register.confirmInTelegram')}</p>
        <p className="text-sm text-muted-foreground">
          {t('register.telegramHint')}
        </p>
      </div>

      {tabOpened ? null : (
        <Button asChild className="w-full">
          <a href={telegramLink} target="_blank" rel="noopener noreferrer">
            <Send />
            {t('register.openTelegram')}
          </a>
        </Button>
      )}

      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {t('register.waitingConfirmation')}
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

function verifyErrorMessage(error: Error | null, t: TFunction): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (error.status === 400)
      return t('register.codeNotFound')
    if (error.status === 410) return t('register.codeExpired')
    if (error.status === 429) return t('register.tooManyChecks')
    if (error.status === 404) return t('register.noActiveApplication')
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
  const { t } = useTranslation()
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
    ? t('register.codeExpired')
    : (verifyErrorMessage(verifyCode.error, t) ?? requestError)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <ShieldCheck className="size-9 text-primary" />
        <p className="font-medium">{t('register.podtverdiChtoEtoTvoy')}</p>
        <p className="text-sm text-muted-foreground">
          {`Добавь код в описание профиля @${username}.`}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
        <code className="text-lg font-semibold tracking-[0.3em]">{code}</code>
        <Button type="button" variant="ghost" size="sm" onClick={copyCode}>
          {copied ? <Check /> : <Copy />}
          {copied ? t('monitoringPost.copied') : t('register.copy')}
        </Button>
      </div>

      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{t('register.otkroyProfilInstagramI')}</li>
        <li>{t('register.vstavKodVOpisanie')}</li>
        <li>{t('register.vernisSyudaINazhmi')}</li>
      </ol>

      <p className="text-center text-xs text-muted-foreground">
        {expired
          ? t('register.codeExpiredResend')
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
        {verifyCode.isPending ? t('register.checking') : t('register.check')}
      </Button>

      <div className="flex items-center justify-between text-sm">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          {t('register.editData')}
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
            ? t('register.resendCode')
            : `Повторить через ${formatMMSS(Math.max(0, resendIn))}`}
        </Button>
      </div>
    </div>
  )
}
