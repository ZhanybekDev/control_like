import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useIsMutating } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Camera,
  Circle,
  Loader2,
  MapPin,
  RotateCcw,
  Send,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { ApiError, requestFailureText } from '@/shared/api'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Progress,
  SearchableSelect,
} from '@/shared/ui'
import { useMyAccount } from '@/entities/account'
import {
  useConfigOptions,
  useNameLabels,
  useSubdivisionHierarchy,
  useSubdivisionRegions,
} from '@/entities/config-option'
import {
  isCaseClosedError,
  isSessionUsedError,
  useStartRecording,
  useSubmitVideoReport,
  videoReportAddress,
  videoReportKeys,
  VIDEO_REPORT_FIELD_LIMITS,
  type RecordingSession,
} from '@/entities/video-report'
import {
  requestPosition,
  type PositionFailure,
  type PositionResult,
} from '../lib/request-position'
import { regionChoices } from '../lib/region-choices'
import {
  useCameraRecorder,
  type CameraFailureState,
  type CameraRecorder,
} from '../lib/use-camera-recorder'
import { GEO_TIMEOUT_MS, MAX_RECORD_MS } from '../model/constants'

const GONE = 410
const PAYLOAD_TOO_LARGE = 413
const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const PERCENT = 100

/** 12 300 мс → «0:12». */
function clock(ms: number): string {
  const seconds = Math.floor(ms / MS_PER_SECOND)
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE)
  return `${minutes}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`
}

/**
 * Видеоотчёт о выезде: адрес и дело → геопозиция → живая запись с камеры до
 * 30 с → просмотр и отправка.
 *
 * Выбора файла нет и быть не должно: отчёт подтверждает, что человек был на
 * месте сейчас, а не что у него есть ролик. Время на кадре ставит сервер —
 * момент выдачи сессии записи, а сессия берётся на каждое «Начать запись»:
 * метка совпадает с началом съёмки, а не с открытием камеры.
 *
 * Без геопозиции к камере не пускают: сервер видео без координат не примет.
 * Точка берётся заново на каждое «К записи» — там, где сейчас снимают, а не
 * там, где открыли окно; переснять её не сбрасывает.
 *
 * Поток внутри создаётся только при открытии: закрыли окно — камера погашена,
 * черновик формы не всплывёт в следующий раз. Пока видео загружается, окно не
 * закрывается: иначе человек не узнал бы, принят ли ролик.
 *
 * `trigger` — элементом, по той же причине, что у `WriteKpdDialog`:
 * `DialogTrigger asChild` передаёт в него обработчик и ref.
 */
export function RecordVideoReportDialog({ trigger }: { trigger: ReactNode }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const submitting = useIsMutating({ mutationKey: videoReportKeys.submit() }) > 0

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && submitting) return
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl" hideClose={submitting}>
        <DialogHeader>
          <DialogTitle>{t('videoReports.record.title')}</DialogTitle>
          <DialogDescription>{t('videoReports.record.description')}</DialogDescription>
        </DialogHeader>
        {open ? <RecordFlow onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function RecordFlow({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const labels = useNameLabels()
  const recorder = useCameraRecorder({ maxDurationMs: MAX_RECORD_MS })
  const startRecording = useStartRecording()
  const submit = useSubmitVideoReport()

  const [step, setStep] = useState<'form' | 'camera'>('form')
  const [caseNumber, setCaseNumber] = useState('')
  const [regionChoice, setRegionChoice] = useState<string | null>(null)
  const [locality, setLocality] = useState('')
  const [street, setStreet] = useState('')
  const [caseError, setCaseError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [session, setSession] = useState<RecordingSession | null>(null)
  // Попытка съёмки: растёт, когда человек ушёл с камеры («Назад», переснять,
  // закрытие окна). Ответ на перевыпуск сессии, пришедший после этого, уже
  // ничего не запускает.
  const attemptRef = useRef(0)
  const [locating, setLocating] = useState(false)
  const [position, setPosition] = useState<PositionResult | null>(null)
  // Геопозиция и сессия приходят асинхронно: после закрытия окна ответ уже
  // не должен ни брать сессию, ни открывать камеру.
  const aliveRef = useRef(true)

  const defaultRegion = useOwnRegion()
  const region = regionChoice ?? defaultRegion ?? ''
  const address = { region, locality: locality.trim(), street: street.trim() }
  const filled =
    caseNumber.trim() !== '' && address.region !== '' && address.locality !== '' && address.street !== ''

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  /**
   * Новая сессия под номер дела. Закрытое дело возвращает к форме с текстом
   * под полем — камера при этом гаснет; другой отказ показывается там, где
   * человек сейчас. `true` — сессия получена.
   */
  const issueSession = async (where: 'form' | 'camera'): Promise<boolean> => {
    setFormError(null)
    setCameraError(null)
    try {
      const fresh = await startRecording.mutateAsync({ caseNumber: caseNumber.trim() })
      setSession(fresh)
      return true
    } catch (error) {
      if (isCaseClosedError(error)) {
        recorder.release()
        setStep('form')
        setCaseError(t('videoReports.record.caseClosed'))
        return false
      }
      const text = requestFailureText(error, t)
      if (where === 'form') setFormError(text)
      else setCameraError(text)
      return false
    }
  }

  // «Повторить» после отказа в геопозиции идёт тем же путём, что и «К записи».
  const goToCamera = async () => {
    if (!filled || locating || startRecording.isPending) return
    setLocating(true)
    const located = await requestPosition(GEO_TIMEOUT_MS)
    if (!aliveRef.current) return
    setLocating(false)
    setPosition(located)
    if (located.status !== 'ready') return
    if (!(await issueSession('form')) || !aliveRef.current) return
    setStep('camera')
    void recorder.open()
  }

  // Новая сессия на каждую запись: время на кадре — момент нажатия, сколько
  // бы человек ни простоял в предпросмотре, и окно отправки отсчитывается
  // от начала съёмки. Дело при этом проверяется ещё раз.
  const beginRecording = async () => {
    const attempt = attemptRef.current
    if (!(await issueSession('camera'))) return
    if (attempt !== attemptRef.current) return
    recorder.start()
  }

  const retake = () => {
    attemptRef.current += 1
    submit.reset()
    setCameraError(null)
    void recorder.open()
  }

  const backToForm = () => {
    attemptRef.current += 1
    recorder.release()
    submit.reset()
    setCameraError(null)
    setStep('form')
  }

  const send = () => {
    if (session === null || recorder.recording === null || position?.status !== 'ready') return
    submit.mutate(
      {
        token: session.token,
        video: recorder.recording.blob,
        address,
        coordinates: position.coordinates,
      },
      { onSuccess: onDone },
    )
  }

  if (step === 'form') {
    return (
      <ReportForm
        caseNumber={caseNumber}
        region={region}
        locality={locality}
        street={street}
        caseError={caseError}
        formError={formError}
        filled={filled}
        pending={startRecording.isPending}
        locating={locating}
        position={position}
        onCaseNumberChange={(value) => {
          setCaseNumber(value)
          setCaseError(null)
        }}
        onRegionChange={setRegionChoice}
        onLocalityChange={setLocality}
        onStreetChange={setStreet}
        onSubmit={() => void goToCamera()}
      />
    )
  }

  const caption = [
    videoReportAddress(address, labels.region),
    t('videoReports.caseNumber', { number: session?.caseNumber ?? caseNumber.trim() }),
  ]

  if (recorder.phase === 'recorded' && recorder.recording !== null) {
    return (
      <div className="space-y-4">
        <video
          src={recorder.recording.url}
          controls
          playsInline
          aria-label={t('videoReports.record.recordedLabel')}
          className="aspect-video w-full rounded-lg bg-black object-contain"
        />
        <Caption lines={caption} />
        {position?.status === 'ready' ? <PositionNote accuracyM={position.coordinates.accuracyM} /> : null}
        {submit.error ? <ErrorNote>{submitFailureText(submit.error, t)}</ErrorNote> : null}
        {cameraError ? <ErrorNote>{cameraError}</ErrorNote> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            onClick={retake}
            disabled={submit.isPending || startRecording.isPending}
          >
            <RotateCcw />
            {t('videoReports.record.retake')}
          </Button>
          <Button
            onClick={send}
            disabled={submit.isPending || position?.status !== 'ready'}
            aria-busy={submit.isPending}
          >
            {submit.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {submit.isPending ? t('common.sending') : t('common.send')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <CameraStep
      recorder={recorder}
      caption={caption}
      cameraError={cameraError}
      renewing={startRecording.isPending}
      onStart={() => void beginRecording()}
      onBack={backToForm}
    />
  )
}

/** Область своего ПССИ — чтобы не выбирать её на каждом выезде. Нет у ПССИ области — `null`. */
function useOwnRegion(): string | null {
  const account = useMyAccount().data
  const options = useConfigOptions().data
  return useMemo(() => {
    if (!account || !options) return null
    const own = options.find(
      (option) => option.category === 'subdivision' && option.value === account.pssiName,
    )
    return own?.region?.name ?? null
  }, [account, options])
}

function ReportForm({
  caseNumber,
  region,
  locality,
  street,
  caseError,
  formError,
  filled,
  pending,
  locating,
  position,
  onCaseNumberChange,
  onRegionChange,
  onLocalityChange,
  onStreetChange,
  onSubmit,
}: {
  caseNumber: string
  region: string
  locality: string
  street: string
  caseError: string | null
  formError: string | null
  filled: boolean
  pending: boolean
  locating: boolean
  position: PositionResult | null
  onCaseNumberChange: (value: string) => void
  onRegionChange: (value: string) => void
  onLocalityChange: (value: string) => void
  onStreetChange: (value: string) => void
  onSubmit: () => void
}) {
  const { t } = useTranslation()
  const labels = useNameLabels()
  const regions = useSubdivisionRegions()
  const subdivisions = useSubdivisionHierarchy()
  const regionOptions = useMemo(
    () => regionChoices(subdivisions.data ?? [], regions.data ?? [], labels.region),
    [subdivisions.data, regions.data, labels],
  )
  const ids = {
    caseNumber: useId(),
    caseError: useId(),
    region: useId(),
    locality: useId(),
    street: useId(),
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSubmit()
      }}
      noValidate
    >
      <div className="space-y-1.5">
        <Label htmlFor={ids.caseNumber}>{t('videoReports.record.caseNumber')}</Label>
        <Input
          id={ids.caseNumber}
          value={caseNumber}
          onChange={(event) => onCaseNumberChange(event.target.value)}
          maxLength={VIDEO_REPORT_FIELD_LIMITS.caseNumber}
          autoComplete="off"
          aria-invalid={caseError !== null}
          aria-describedby={caseError !== null ? ids.caseError : undefined}
        />
        {caseError !== null ? (
          <p id={ids.caseError} role="alert" className="text-sm text-destructive">
            {caseError}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={ids.region}>{t('videoReports.record.region')}</Label>
        <SearchableSelect
          id={ids.region}
          className="w-full"
          ariaLabel={t('videoReports.record.region')}
          value={region}
          onChange={onRegionChange}
          placeholder={t('videoReports.record.regionPlaceholder')}
          loading={regions.isPending || subdivisions.isPending}
          options={regionOptions}
        />
        {regions.isError || subdivisions.isError ? (
          <p className="text-sm text-destructive">{t('videoReports.record.regionsFailed')}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={ids.locality}>{t('videoReports.record.locality')}</Label>
        <Input
          id={ids.locality}
          value={locality}
          onChange={(event) => onLocalityChange(event.target.value)}
          maxLength={VIDEO_REPORT_FIELD_LIMITS.locality}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={ids.street}>{t('videoReports.record.street')}</Label>
        <Input
          id={ids.street}
          value={street}
          onChange={(event) => onStreetChange(event.target.value)}
          maxLength={VIDEO_REPORT_FIELD_LIMITS.street}
        />
      </div>

      <GeoStatus position={position} locating={locating} onRetry={onSubmit} />
      {formError !== null ? <ErrorNote>{formError}</ErrorNote> : null}
      {!filled ? (
        <p className="text-sm text-muted-foreground">{t('videoReports.record.fillAll')}</p>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={!filled || pending || locating}
        aria-busy={pending || locating}
      >
        {pending || locating ? <Loader2 className="animate-spin" /> : <Camera />}
        {pending ? t('videoReports.record.checkingCase') : t('videoReports.record.toCamera')}
      </Button>
    </form>
  )
}

function CameraStep({
  recorder,
  caption,
  cameraError,
  renewing,
  onStart,
  onBack,
}: {
  recorder: CameraRecorder
  caption: string[]
  cameraError: string | null
  renewing: boolean
  onStart: () => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  // Поля — по отдельности: `attachPreview` уходит в `ref`, и объект целиком
  // линтер считал бы ссылкой, которую нельзя читать при рендере.
  const { phase, failure, elapsedMs, attachPreview, open, stop } = recorder
  const recording = phase === 'recording'

  if (phase === 'failed' && failure !== null) {
    return (
      <div className="space-y-4">
        <ErrorNote>{cameraFailureText(failure, t)}</ErrorNote>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            {t('videoReports.record.back')}
          </Button>
          <Button onClick={() => void open()}>
            <RotateCcw />
            {t('common.retry')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        <video
          ref={attachPreview}
          autoPlay
          muted
          playsInline
          aria-label={t('videoReports.record.previewLabel')}
          className="size-full object-cover"
        />
        {phase === 'opening' || phase === 'idle' ? (
          <span className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t('videoReports.record.cameraOpening')}
          </span>
        ) : null}
        {recording ? (
          <span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-md bg-black/60 px-2 py-1 text-xs font-medium text-white tabular-nums">
            <Circle className="size-3 animate-pulse fill-destructive text-destructive" aria-hidden />
            {t('videoReports.record.timer', {
              elapsed: clock(elapsedMs),
              total: clock(MAX_RECORD_MS),
            })}
          </span>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 bg-black/55 px-3 py-2 text-xs text-white">
          {caption.map((line) => (
            <p key={line} className="break-words">
              {line}
            </p>
          ))}
        </div>
      </div>

      {recording ? (
        <Progress
          value={(elapsedMs / MAX_RECORD_MS) * PERCENT}
          aria-label={t('videoReports.record.progressLabel')}
          indicatorClassName="bg-destructive"
        />
      ) : null}
      {cameraError !== null ? <ErrorNote>{cameraError}</ErrorNote> : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onBack} disabled={recording}>
          <ArrowLeft />
          {t('videoReports.record.back')}
        </Button>
        {recording ? (
          <Button variant="destructive" onClick={stop}>
            <Square />
            {t('videoReports.record.stop')}
          </Button>
        ) : (
          <Button
            onClick={onStart}
            disabled={phase !== 'ready' || renewing}
            aria-busy={renewing}
          >
            {renewing ? <Loader2 className="animate-spin" /> : <Circle className="fill-current" />}
            {t('videoReports.record.start', { seconds: MAX_RECORD_MS / MS_PER_SECOND })}
          </Button>
        )}
      </div>
    </div>
  )
}

function Caption({ lines }: { lines: string[] }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2 text-sm">
      {lines.map((line) => (
        <p key={line} className="break-words">
          {line}
        </p>
      ))}
    </div>
  )
}

function PositionNote({ accuracyM }: { accuracyM: number }) {
  const { t } = useTranslation()
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <MapPin className="size-4" aria-hidden />
      {t('videoReports.record.geo.ready', { accuracy: accuracyM })}
    </p>
  )
}

/**
 * Состояние геопозиции на форме. Отказ остаётся на экране и во время
 * повторного запроса — с неактивной «Повторить»: второй `getCurrentPosition`
 * поверх первого не запускается.
 */
function GeoStatus({
  position,
  locating,
  onRetry,
}: {
  position: PositionResult | null
  locating: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()

  if (position?.status === 'failed') {
    return (
      <div
        role="alert"
        className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
      >
        <p className="flex items-start gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{geoFailureText(position.reason, t)}</span>
        </p>
        {position.reason === 'denied' || position.reason === 'unavailable' ? (
          <ul className="list-disc space-y-1 pl-10 text-foreground">
            <li>{t('videoReports.record.geo.howToAndroid')}</li>
            <li>{t('videoReports.record.geo.howToIos')}</li>
          </ul>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-6"
          disabled={locating}
          aria-busy={locating}
          onClick={onRetry}
        >
          {locating ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          {t('common.retry')}
        </Button>
      </div>
    )
  }

  if (locating) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t('videoReports.record.geo.pending')}
      </p>
    )
  }

  if (position?.status === 'ready') return <PositionNote accuracyM={position.coordinates.accuracyM} />

  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
      {t('videoReports.record.geo.hint')}
    </p>
  )
}

function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

type Translate = ReturnType<typeof useTranslation>['t']

function cameraFailureText(failure: CameraFailureState, t: Translate): string {
  switch (failure.kind) {
    case 'unsupported':
      return t('videoReports.record.camera.unsupported')
    case 'denied':
      return t('videoReports.record.camera.denied')
    case 'notFound':
      return t('videoReports.record.camera.notFound')
    case 'busy':
      return t('videoReports.record.camera.busy')
    case 'recorder':
      return t('videoReports.record.camera.recorder')
    case 'unknown':
      return t('videoReports.record.camera.unknown', { message: failure.message ?? '' })
  }
}

function geoFailureText(reason: PositionFailure, t: Translate): string {
  switch (reason) {
    case 'insecure':
      return t('videoReports.record.geo.insecure')
    case 'unsupported':
      return t('videoReports.record.geo.unsupported')
    case 'denied':
      return t('videoReports.record.geo.denied')
    case 'unavailable':
      return t('videoReports.record.geo.unavailable')
    case 'timeout':
      return t('videoReports.record.geo.timeout')
  }
}

function submitFailureText(error: unknown, t: Translate): string {
  if (isSessionUsedError(error)) return t('videoReports.record.sessionUsed')
  if (error instanceof ApiError && error.status === GONE) return t('videoReports.record.sessionExpired')
  if (error instanceof ApiError && error.status === PAYLOAD_TOO_LARGE) {
    return t('videoReports.record.tooLarge')
  }
  return requestFailureText(error, t)
}
