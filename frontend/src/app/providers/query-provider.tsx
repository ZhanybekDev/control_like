import { useEffect, type ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/shared/config'
import { blockPersonalPush, setUnauthorizedHandler } from '@/shared/api'
import { sessionKeys } from '@/entities/session'

export function QueryProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    // On a code-less 401 (expired app JWT) clear the cached session so
    // RequireAuth redirects to /login instead of leaving the user stuck.
    setUnauthorizedHandler(() => {
      void blockPersonalPush()
      queryClient.setQueryData(sessionKeys.me(), null)
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
