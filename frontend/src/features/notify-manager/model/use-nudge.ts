import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  nudgeForbidden,
  nudgeHasNoTelegram,
  nudgeTooEarly,
  useNudgeManager,
} from '@/entities/org'
import { useToast } from '@/shared/ui'

/** Раз в секунду — столько же, сколько тикает обратный отсчёт на кнопке. */
const TICK_MS = 1000

export interface NudgeApi {
  /** Отправить оповещение этому сотруднику. */
  send: (accountId: number, name: string) => Promise<void>
  /** Идёт ли прямо сейчас запрос по этому узлу. */
  isSending: (accountId: number) => boolean
  /** Сколько секунд до повтора; `0` — можно прямо сейчас. */
  secondsLeft: (accountId: number) => number
}

/**
 * Кнопка «Оповестить» вместе с паузой между повторами.
 *
 * Пауза живёт здесь, а не в дереве: она про конкретную пару «кто дёргает —
 * кого», а дерево про иерархию. Источник правды всё равно сервер — он ответит
 * 429, даже если клиент забудет; здешний отсчёт нужен ровно для того, чтобы
 * человек не жал в стену и видел, сколько ждать.
 *
 * Момент окончания приходит с сервера и в успехе тоже, а не только в отказе:
 * иначе кнопка оживала бы сразу после отправки и гасла только со второго
 * нажатия — то есть учила бы человека, что она сломана.
 */
export function useNudge(): NudgeApi {
  const { t } = useTranslation()
  const { toast } = useToast()
  const nudge = useNudgeManager()
  const [blockedUntil, setBlockedUntil] = useState<ReadonlyMap<number, number>>(
    new Map(),
  )
  const [sending, setSending] = useState<ReadonlySet<number>>(new Set())
  const [now, setNow] = useState(() => Date.now())

  // Часы тикают только пока есть что отсчитывать: таймер, работающий на пустом
  // экране, перерисовывал бы дерево раз в секунду просто так.
  const hasCountdown = useMemo(
    () => [...blockedUntil.values()].some((until) => until > now),
    [blockedUntil, now],
  )

  useEffect(() => {
    if (!hasCountdown) return
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [hasCountdown])

  const block = useCallback((accountId: number, until: string) => {
    setBlockedUntil((current) =>
      new Map(current).set(accountId, new Date(until).getTime()),
    )
  }, [])

  const send = useCallback(
    async (accountId: number, name: string): Promise<void> => {
      setSending((current) => new Set(current).add(accountId))
      try {
        const result = await nudge.mutateAsync(accountId)
        block(accountId, result.nextAllowedAt)
        toast({
          title: t('notifyManager.sent', { name }),
          description: t('notifyManager.sentHint'),
        })
      } catch (error) {
        const tooEarly = nudgeTooEarly(error)
        if (tooEarly !== null) {
          // Кнопка гаснет ровно до того момента, который назвал сервер: иначе
          // человек упёрся бы в тот же отказ ещё раз.
          block(accountId, tooEarly.nextAllowedAt)
          toast({
            variant: 'destructive',
            title: t('notifyManager.tooEarly', { name }),
            description: t('notifyManager.retryIn', {
              time: formatWait(t, tooEarly.retryAfterSeconds),
            }),
          })
          return
        }
        if (nudgeHasNoTelegram(error)) {
          toast({
            variant: 'destructive',
            title: t('notifyManager.noTelegram', { name }),
            description: t('notifyManager.noTelegramHint'),
          })
          return
        }
        if (nudgeForbidden(error)) {
          toast({
            variant: 'destructive',
            title: t('notifyManager.forbidden'),
            description: t('notifyManager.forbiddenHint'),
          })
          return
        }
        toast({
          variant: 'destructive',
          title: t('notifyManager.failed', { name }),
          description: error instanceof Error ? error.message : undefined,
        })
      } finally {
        setSending((current) => {
          const next = new Set(current)
          next.delete(accountId)
          return next
        })
      }
    },
    [nudge, block, toast, t],
  )

  const secondsLeft = useCallback(
    (accountId: number): number => {
      const until = blockedUntil.get(accountId)
      if (until === undefined) return 0
      return Math.max(0, Math.ceil((until - now) / 1000))
    },
    [blockedUntil, now],
  )

  const isSending = useCallback(
    (accountId: number) => sending.has(accountId),
    [sending],
  )

  return { send, isSending, secondsLeft }
}

/**
 * Ожидание словами: «12 мин» вместо «731 с».
 *
 * Секунды показываются только под минуту — там они и правда о чём-то говорят.
 * Выше минуты счёт округляется вверх: сказать «0 мин» и заставить ждать ещё
 * полминуты хуже, чем пообещать минуту.
 */
export function formatWait(
  translate: TFunction,
  seconds: number,
): string {
  return seconds < 60
    ? translate('notifyManager.waitSeconds', { count: seconds })
    : translate('notifyManager.waitMinutes', { count: Math.ceil(seconds / 60) })
}
