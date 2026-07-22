import { useEffect, useRef, useState } from 'react'
import { Check, LogIn, Loader2, TriangleAlert, X } from 'lucide-react'
import { Button } from '@/shared/ui'
import { ENV } from '@/shared/config'
import { ApiError, apiPost } from '@/shared/api'
import { cn } from '@/shared/lib'
import {
  LOGIN_STEP_LABEL,
  LOGIN_STEPS,
  type LoginEvent,
  type LoginStep,
} from '@/entities/instagram'

type StepState = 'idle' | 'running' | 'done' | 'failed'

const EMPTY: Record<LoginStep, StepState> = Object.fromEntries(
  LOGIN_STEPS.map((step) => [step, 'idle']),
) as Record<LoginStep, StepState>

function StepRow({ step, state }: { step: LoginStep; state: StepState }) {
  return (
    <li
      className={cn(
        'flex items-center gap-2 text-sm',
        state === 'idle' && 'text-muted-foreground/60',
        state === 'failed' && 'text-destructive',
      )}
    >
      <span className="flex size-4 items-center justify-center">
        {state === 'running' ? <Loader2 className="size-4 animate-spin" /> : null}
        {state === 'done' ? <Check className="size-4 text-emerald-500" /> : null}
        {state === 'failed' ? <X className="size-4" /> : null}
      </span>
      {LOGIN_STEP_LABEL[step]}
    </li>
  )
}

/**
 * Starts a login and renders its progress live.
 *
 * The stream is opened after the POST returns, and the server replays what it
 * already recorded — so nothing is lost in the gap. A panel opened without
 * starting an attempt (reopened modal, page reload mid-login) adopts the first
 * attemptId it sees and follows that one.
 */
export function InstagramLoginPanel() {
  const [steps, setSteps] = useState<Record<LoginStep, StepState>>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [username, setUsername] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sourceRef = useRef<EventSource | null>(null)
  const attemptRef = useRef<string | null>(null)

  useEffect(() => {
    return () => sourceRef.current?.close()
  }, [])

  function close() {
    sourceRef.current?.close()
    sourceRef.current = null
    setBusy(false)
  }

  function subscribe() {
    sourceRef.current?.close()
    const source = new EventSource(
      `${ENV.apiBaseUrl}/instagram/login/events`,
      { withCredentials: true },
    )
    sourceRef.current = source

    source.onmessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as LoginEvent
      if (attemptRef.current === null) attemptRef.current = event.attemptId
      if (event.attemptId !== attemptRef.current) return

      setSteps((current) => ({ ...current, [event.step]: event.state }))
      if (event.state === 'failed') setError(event.message ?? null)
      if (event.terminal) {
        if (event.state === 'done') setUsername(event.message ?? null)
        // The server completes the stream; without closing here the browser
        // would reconnect in a loop.
        close()
      }
    }
    source.onerror = () => {
      setError('Соединение с сервером прервалось — обновите страницу')
      close()
    }
  }

  async function start() {
    setSteps(EMPTY)
    setError(null)
    setUsername(null)
    setBusy(true)
    attemptRef.current = null

    try {
      const { attemptId } = await apiPost<{ attemptId: string }>(
        '/instagram/login',
        {},
      )
      attemptRef.current = attemptId
      subscribe()
    } catch (caught) {
      setBusy(false)
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Не удалось запустить вход',
      )
    }
  }

  const started = busy || username !== null || error !== null

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button onClick={() => void start()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <LogIn />}
          Войти
        </Button>
        {username ? (
          <span className="text-sm text-emerald-600 dark:text-emerald-400">
            Сессия активна — @{username}
          </span>
        ) : null}
      </div>

      {started ? (
        <ul className="space-y-1.5 rounded-lg border border-border/70 p-3">
          {LOGIN_STEPS.map((step) => (
            <StepRow key={step} step={step} state={steps[step]} />
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {error}
            {/* A checkpoint is the one failure the admin can only clear by
                hand, so point at the manual tab instead of leaving them stuck. */}
            {error.includes('подтверждения входа')
              ? ' Вкладка «Вручную» рядом.'
              : ''}
          </span>
        </p>
      ) : null}
    </div>
  )
}
