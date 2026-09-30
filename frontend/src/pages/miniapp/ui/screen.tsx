import type { ReactNode } from 'react'
import { Loader2, TriangleAlert } from 'lucide-react'
import { cn } from '@/shared/lib'
import { Button } from '@/shared/ui'

/**
 * Экран Mini App: заголовок и содержимое на всю ширину телефона. Шапки и меню
 * сайта здесь нет — назад ведёт кнопка Telegram.
 */
export function Screen({
  title,
  actions,
  children,
}: {
  title: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl font-semibold tracking-tight break-words">
          {title}
        </h1>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </header>
      {children}
    </div>
  )
}

/** Загрузка или отказ вместо содержимого экрана. */
export function Notice({
  icon,
  children,
  action,
}: {
  icon: 'spinner' | 'alert'
  children: ReactNode
  /** Что сделать с отказом — например, повторить запрос: обрыв связи на телефоне не повод закрывать приложение. */
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="py-6">
      <p
        role={icon === 'alert' ? 'alert' : undefined}
        className={cn(
          'flex items-center gap-2 text-sm',
          icon === 'alert' ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {icon === 'spinner' ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
        )}
        {children}
      </p>
      {action ? (
        <Button variant="outline" size="sm" className="mt-3" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  )
}
