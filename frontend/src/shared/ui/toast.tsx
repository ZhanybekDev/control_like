import * as React from 'react'
import { Toast as ToastPrimitive } from 'radix-ui'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/shared/lib/utils'
import {
  ToastContext,
  type ToastApi,
  type ToastInput,
  type ToastVariant,
} from './toast-context'

/** Обычное сообщение замечают краем глаза; ошибку читают. */
const DURATION_BY_VARIANT: Record<ToastVariant, number> = {
  default: 5000,
  destructive: 9000,
}

interface ToastItem extends ToastInput {
  id: number
}

const VARIANT_CLASS: Record<ToastVariant, string> = {
  default: 'bg-popover text-popover-foreground ring-foreground/10',
  destructive:
    'bg-popover text-popover-foreground ring-destructive/40 border-l-4 border-destructive',
}

/**
 * Всплывающие сообщения приложения.
 *
 * До оргструктуры их в проекте не было: результат действия показывался строкой
 * под кнопкой. Строка работает, пока кнопка на экране, — но «Оповестить» живёт
 * в выпадающем меню узла дерева, и меню закрывается раньше, чем приходит ответ
 * сервера. Сообщению стало негде появиться, поэтому появился тост.
 *
 * На Radix Toast, который уже лежит в зависимостях зонтиком `radix-ui`:
 * отдельная библиотека ради одного компонента здесь не нужна. Radix берёт на
 * себя то, ради чего тосты и сложны, — очередь, паузу при наведении, горячую
 * клавишу F8 к области сообщений и озвучивание через `aria-live`.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const [items, setItems] = React.useState<ToastItem[]>([])
  const nextId = React.useRef(1)

  const dismiss = React.useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])

  const toast = React.useCallback((input: ToastInput): number => {
    const id = nextId.current++
    setItems((current) => [...current, { ...input, id }])
    return id
  }, [])

  // Значение мемоизируется: без этого каждый рендер провайдера пересоздавал бы
  // объект и перерисовывал всё, что тосты вообще умеет показывать.
  const api = React.useMemo<ToastApi>(
    () => ({ toast, dismiss }),
    [toast, dismiss],
  )

  return (
    <ToastContext.Provider value={api}>
      <ToastPrimitive.Provider swipeDirection="right">
        {children}
        {items.map((item) => {
          const variant = item.variant ?? 'default'
          return (
            <ToastPrimitive.Root
              key={item.id}
              duration={item.duration ?? DURATION_BY_VARIANT[variant]}
              onOpenChange={(open) => {
                if (!open) dismiss(item.id)
              }}
              className={cn(
                'grid grid-cols-[1fr_auto] items-start gap-3 rounded-lg p-4 ring-1 shadow-lg',
                'data-open:animate-in data-open:slide-in-from-top-full sm:data-open:slide-in-from-right-full',
                'data-closed:animate-out data-closed:fade-out-80',
                'data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=cancel]:translate-x-0 data-[swipe=end]:animate-out',
                VARIANT_CLASS[variant],
              )}
            >
              <div className="grid gap-1">
                <ToastPrimitive.Title className="text-sm font-medium">
                  {item.title}
                </ToastPrimitive.Title>
                {item.description ? (
                  <ToastPrimitive.Description className="text-sm text-muted-foreground">
                    {item.description}
                  </ToastPrimitive.Description>
                ) : null}
                {item.action ? (
                  <ToastPrimitive.Action
                    altText={item.action.label}
                    onClick={item.action.onSelect}
                    className="mt-1 justify-self-start rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {item.action.label}
                  </ToastPrimitive.Action>
                ) : null}
              </div>
              <ToastPrimitive.Close
                className="rounded-md text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={t('common.close')}
              >
                <X className="size-4" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          )
        })}
        {/* Очередь идёт сверху вниз: свежий тост — у края экрана, первым. */}
        <ToastPrimitive.Viewport className="fixed top-0 right-0 z-100 flex max-h-screen w-full flex-col-reverse gap-2 p-4 sm:max-w-sm" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  )
}
