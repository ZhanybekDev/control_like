import * as React from 'react'

import { cn } from '@/shared/lib/utils'

/**
 * Значок WhatsApp — у ссылок «написать в WhatsApp». Брендовых значков в
 * lucide нет, поэтому свой, в том же стиле: контур в 2px, `currentColor`.
 * Рисунок — `brand-whatsapp` из Tabler Icons (MIT).
 */
function WhatsAppIcon({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <svg
      data-slot="whatsapp-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn('size-4 shrink-0', className)}
      {...props}
    >
      <path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" />
      <path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" />
    </svg>
  )
}

export { WhatsAppIcon }
