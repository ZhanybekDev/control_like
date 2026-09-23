import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ListFilter } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/shared/ui'

export interface OrgViewOption<Id extends string> {
  id: Id
  label: string
  hint: string
}

/**
 * Выбор того, что показывает страница, — списком в выезжающей панели.
 *
 * Вкладок здесь было бы три, и все три — про одно дерево: строка вкладок
 * читалась бы как три раздела, которых нет. Панель же спрашивает прямо: что
 * показать, — и остаётся местом, куда положить следующий отбор, не растягивая
 * заголовок страницы.
 *
 * Выбор один, и панель закрывается сразу за ним: подтверждать нечего.
 */
export function OrgViewPicker<Id extends string>({
  views,
  value,
  onChange,
}: {
  views: readonly OrgViewOption<Id>[]
  value: Id
  onChange: (id: Id) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const current = views.find((view) => view.id === value)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-2">
          <ListFilter />
          {/* Кнопка называет текущий вид. Вида, которого нет в списке, она не
              называет — тогда она называет себя, а не выдумывает подпись. */}
          {current?.label ?? t('org.views.label')}
        </Button>
      </SheetTrigger>

      <SheetContent>
        <SheetHeader>
          <SheetTitle>{t('org.views.label')}</SheetTitle>
          <SheetDescription>{t('org.views.hint')}</SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-col gap-1 overflow-y-auto px-2 pb-5">
          {views.map((view) => {
            const active = view.id === value
            return (
              <button
                key={view.id}
                type="button"
                // Не радиокнопки: выбор применяется нажатием и панель тут же
                // закрывается, так что состояния «выбрано, но не применено» не
                // бывает. Нажатая кнопка — ровно то, что здесь происходит.
                aria-pressed={active}
                onClick={() => {
                  onChange(view.id)
                  setOpen(false)
                }}
                className={cn(
                  'flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                  'hover:bg-accent hover:text-accent-foreground',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active && 'bg-accent text-accent-foreground',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    {view.label}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {view.hint}
                  </span>
                </span>
                {active ? (
                  <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                ) : null}
              </button>
            )
          })}
        </div>
      </SheetContent>
    </Sheet>
  )
}
