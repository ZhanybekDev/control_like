import * as React from 'react'

import { cn } from '@/shared/lib/utils'

/**
 * Значок Instagram — у полей, где вводят ник в Instagram (Username).
 * В наборе иконок проекта (lucide 1.x) брендовых значков нет, поэтому свой:
 * тот же стиль — контур в 2px, `currentColor`.
 */
function InstagramIcon({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <svg
      data-slot="instagram-icon"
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
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  )
}

export { InstagramIcon }
