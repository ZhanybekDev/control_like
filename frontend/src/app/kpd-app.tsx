import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/shared/config'
import { KpdPage } from '@/pages/kpd'

/**
 * Корень Telegram Mini App.
 *
 * Без роутера, сессии и обвязки админки: страница одна, а личность подтверждает
 * подпись Telegram, а не cookie-сессия. Всё, что сюда импортировано, телефон
 * качает и исполняет до первого кадра, поэтому общий `App` не годится.
 */
export function KpdApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <KpdPage />
    </QueryClientProvider>
  )
}
