import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, MoreHorizontal } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useReturnFocus,
} from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { ResolvedAction } from '../model/types'

/**
 * Действия узла: меню и подтверждение.
 *
 * Подтверждение живёт здесь, а не у каждого действия, ровно потому, что
 * действие описывается данными (`confirm: () => ({ title, description })`), а не
 * разметкой. Иначе каждое новое действие тащило бы за собой свой диалог, и
 * половина из них однажды оказалась бы без него.
 */
export function OrgNodeActions({
  actions,
  label,
}: {
  actions: readonly ResolvedAction[]
  /** Чьи это действия — читалка объявит «Действия: Иванов И.И.». */
  label: string
}) {
  const { t } = useTranslation()
  const [pending, setPending] = useState<ResolvedAction | null>(null)
  const busy = actions.some((action) => action.running)
  const returnFocus = useReturnFocus()
  const trigger = useRef<HTMLButtonElement>(null)

  if (actions.length === 0) return null

  return (
    <>
      <DropdownMenu>
        {/* Ссылка живёт на триггере, а не на кнопке: свой `ref` на `Button`
            внутри `asChild` перебивает тот, которым Radix держит триггер, и
            меню перестаёт открываться вовсе. */}
        <DropdownMenuTrigger asChild ref={trigger}>
          <Button
            variant="ghost"
            size="icon-sm"
            // Кнопка проявляется, когда карточка под курсором или в фокусе, и
            // остаётся, пока меню открыто или действие идёт: сорок многоточий
            // на дереве — шум, а нужное всегда под рукой, которая уже на
            // карточке. Где наведения нет — на телефоне, — кнопка видна всегда.
            className={cn(
              'shrink-0 text-muted-foreground transition-opacity',
              'opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100',
              'focus-visible:opacity-100 data-[state=open]:opacity-100',
              '[@media(hover:none)]:opacity-100',
              busy && 'opacity-100',
            )}
            aria-label={t('org.actionsFor', { name: label })}
            // Меню не участвует в обходе дерева стрелками: Tab внутри
            // виджета — это вход и выход, а не путешествие по кнопкам.
            tabIndex={-1}
          >
            {busy ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {actions.map((action) => {
            const Icon = action.icon
            const item = (
              <DropdownMenuItem
                key={action.id}
                disabled={action.disabled || action.running}
                onSelect={() => {
                  // Фокус уходит на кнопку меню ДО открытия диалога, и это не
                  // косметика. Без `preventDefault` меню закрывается — так и
                  // надо, иначе пункт остался бы висеть под диалогом, — но
                  // вместе с ним исчезает и элемент, на который диалог вернул
                  // бы фокус, и человек с клавиатуры оказывается в начале
                  // страницы. Кнопка действий остаётся на карточке.
                  trigger.current?.focus()
                  if (action.confirm) setPending(action)
                  else action.run()
                }}
                className={cn(action.running && 'opacity-70')}
              >
                {action.running ? (
                  <Loader2 className="animate-spin" />
                ) : Icon ? (
                  <Icon />
                ) : null}
                {action.label}
              </DropdownMenuItem>
            )

            // Погасшая кнопка без объяснения читается как поломка.
            return action.disabledReason === null ? (
              item
            ) : (
              <Tooltip key={action.id}>
                <TooltipTrigger asChild>
                  <span className="block">{item}</span>
                </TooltipTrigger>
                <TooltipContent side="left">
                  {action.disabledReason}
                </TooltipContent>
              </Tooltip>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
      >
        <AlertDialogContent {...returnFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.confirm?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {pending?.confirm?.cancelLabel ?? t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                pending?.confirm?.destructive &&
                  'bg-destructive text-destructive-foreground hover:bg-destructive/90',
              )}
              onClick={() => {
                pending?.run()
                setPending(null)
              }}
            >
              {pending?.confirm?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
