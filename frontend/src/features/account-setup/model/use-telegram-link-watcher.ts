import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sessionKeys } from '@/entities/session'

// How often the wizard re-asks whether the bot has linked the account. Short
// enough that returning from Telegram feels immediate, long enough to be
// nothing: it runs only while one employee sits on the first-login dialog.
const POLL_MS = 3000

/**
 * Watches for the bot writing the Telegram handle.
 *
 * The handle cannot be typed — it is the bot that records it, on another device
 * as often as not — so the wizard has no event to react to. `useCurrentUser`
 * deliberately keeps `staleTime: Infinity` for the whole app, so the refresh is
 * asked for here, and only while it is actually needed: the interval starts when
 * Telegram is the thing being waited on and stops the moment it arrives.
 */
export function useTelegramLinkWatcher(enabled: boolean): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled) return
    const timer = setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: sessionKeys.me() })
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [enabled, queryClient])
}
