import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sessionKeys } from '@/entities/session'

// Someone who walks straight to the bot is back within seconds, so the first
// minute is checked briskly. After that they are doing something else — asking
// a colleague, installing Telegram — and there is no reason to keep asking at
// the same rate. Nobody can close this dialog, so an unpaced poll would run for
// as long as the tab is open.
const EAGER_MS = 3000
const EAGER_ATTEMPTS = 20
const PATIENT_MS = 15000

/**
 * Watches for the bot writing the Telegram handle.
 *
 * The handle cannot be typed — it is the bot that records it, on another device
 * as often as not — so the wizard has no event to react to. `useCurrentUser`
 * deliberately keeps `staleTime: Infinity` for the whole app, so the refresh is
 * asked for here, and only while it is actually needed: the polling starts when
 * Telegram is the thing being waited on and stops the moment it arrives.
 */
export function useTelegramLinkWatcher(enabled: boolean): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled) return

    let attempt = 0
    let timer: ReturnType<typeof setTimeout>

    // A chain of timeouts rather than an interval: the delay has to grow, and a
    // fresh request must not be queued while the previous one is still out.
    const tick = (): void => {
      timer = setTimeout(
        () => {
          attempt += 1
          void queryClient
            .invalidateQueries({ queryKey: sessionKeys.me() })
            .finally(tick)
        },
        attempt < EAGER_ATTEMPTS ? EAGER_MS : PATIENT_MS,
      )
    }
    tick()

    return () => clearTimeout(timer)
  }, [enabled, queryClient])
}
