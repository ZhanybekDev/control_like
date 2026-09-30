import { useMemo } from 'react'
import { cn } from '@/shared/lib'
import { splitLinks } from '../lib/split-links'

/** Текст пузыря со ссылками, которые открываются в новой вкладке. */
export function MessageText({ text, mine }: { text: string; mine: boolean }) {
  const segments = useMemo(() => splitLinks(text), [text])
  return (
    <>
      {segments.map((segment, index) =>
        segment.href === null ? (
          segment.text
        ) : (
          <a
            key={index}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'font-medium underline underline-offset-2 [overflow-wrap:anywhere]',
              mine
                ? 'decoration-primary-foreground/50 hover:decoration-primary-foreground'
                : 'text-primary decoration-primary/40 hover:decoration-primary',
            )}
          >
            {segment.text}
          </a>
        ),
      )}
    </>
  )
}
