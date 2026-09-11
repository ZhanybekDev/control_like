import { ToastProvider, TooltipProvider } from '@/shared/ui'
import { QueryProvider } from './providers/query-provider'
import { RouterProvider } from './providers/router-provider'

export function App() {
  return (
    <QueryProvider>
      <TooltipProvider>
        <ToastProvider>
          <RouterProvider />
        </ToastProvider>
      </TooltipProvider>
    </QueryProvider>
  )
}
