import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/shared/lib'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './dialog'

// A compact clickable tile: icon + title + a short summary (count or status).
// Clicking opens a large modal with the full block. Used by the monitoring
// dashboard and the configuration page.
export function DashboardTile({
  icon: Icon,
  title,
  summary,
  modalTitle,
  modalDescription,
  wide = false,
  param,
  children,
}: {
  icon: LucideIcon
  title: string
  summary: ReactNode
  modalTitle?: string
  modalDescription?: ReactNode
  // Wider modal — for content laid out in a multi-column grid (e.g. the posts).
  wide?: boolean
  // When set, the open state is bound to this URL search param instead of local
  // state, so a detail page can reopen this modal by linking to `?<param>=1`.
  param?: string
  children: ReactNode
}) {
  const [localOpen, setLocalOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()

  const open = param ? searchParams.has(param) : localOpen
  const setOpen = (next: boolean) => {
    if (!param) {
      setLocalOpen(next)
      return
    }
    setSearchParams(
      (prev) => {
        const next2 = new URLSearchParams(prev)
        if (next) next2.set(param, '1')
        else next2.delete(param)
        return next2
      },
      { replace: true },
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex flex-col gap-4 rounded-xl bg-card p-5 text-left ring-1 ring-foreground/10 transition-colors hover:bg-muted/40 hover:ring-foreground/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="flex items-center gap-2.5 text-base font-medium">
          <Icon className="size-5 text-muted-foreground" />
          {title}
        </span>
        {summary}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className={cn(
            'max-h-[85vh] overflow-y-auto',
            wide ? 'max-w-4xl' : 'max-w-2xl',
          )}
        >
          <DialogHeader>
            <DialogTitle>{modalTitle ?? title}</DialogTitle>
            {modalDescription ? (
              <DialogDescription>{modalDescription}</DialogDescription>
            ) : null}
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    </>
  )
}

// The big-number summary used by count-based tiles.
export function TileMetric({
  value,
  label,
}: {
  value: ReactNode
  label: string
}) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-4xl font-semibold text-foreground">{value}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  )
}
