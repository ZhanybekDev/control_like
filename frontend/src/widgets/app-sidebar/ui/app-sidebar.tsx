import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/shared/lib'
import { Button } from '@/shared/ui'
import { SidebarContent } from './sidebar-content'

// A fixed rail on desktop (lg+); a slide-over drawer with a backdrop on mobile.
// `open`/`onClose` control only the mobile drawer — the desktop rail is always
// visible.
export function AppSidebar({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-border/70 bg-background lg:block">
        <SidebarContent />
      </aside>

      <div
        className={cn(
          'fixed inset-0 z-50 lg:hidden',
          open ? 'pointer-events-auto' : 'pointer-events-none',
        )}
        aria-hidden={!open}
      >
        <div
          className={cn(
            'absolute inset-0 bg-black/40 transition-opacity duration-200',
            open ? 'opacity-100' : 'opacity-0',
          )}
          onClick={onClose}
        />
        <aside
          className={cn(
            'absolute inset-y-0 left-0 w-64 border-r border-border/70 bg-background shadow-xl transition-transform duration-200',
            open ? 'translate-x-0' : '-translate-x-full',
          )}
          role="dialog"
          aria-modal="true"
          aria-label={t('nav.menuLabel')}
        >
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 top-3 text-muted-foreground"
            onClick={onClose}
            aria-label={t('nav.close')}
          >
            <X className="size-4" />
          </Button>
          <SidebarContent onNavigate={onClose} />
        </aside>
      </div>
    </>
  )
}
