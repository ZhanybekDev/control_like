import type { ReactNode } from 'react'

// The shared shell for every top-level page: an optional back link, a consistent
// title (with optional right-aligned actions), an optional description, then the
// page content. Keeps heading size, spacing and description width uniform across
// pages instead of each page rolling its own.
export function PageContainer({
  title,
  description,
  actions,
  back,
  children,
}: {
  title: string
  description?: ReactNode
  // Right-aligned controls next to the title (e.g. a refresh button).
  actions?: ReactNode
  // A back link rendered above the title (detail pages provide their own <Link>).
  back?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className="space-y-8">
      <div className="space-y-2">
        {back}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            {description ? (
              <p className="max-w-2xl text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="shrink-0">{actions}</div> : null}
        </div>
      </div>
      {children}
    </section>
  )
}
