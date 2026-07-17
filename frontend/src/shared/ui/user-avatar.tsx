import { cn } from '@/shared/lib'

// Initials from a name: first letters of the first two words (e.g. "Курманалиева
// Гульнура" → "КГ"); for a single word, its first two letters ("admin" → "AD").
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

// A simple initials avatar — there is no avatar upload, so the name's initials
// stand in as the picture.
export function UserAvatar({
  name,
  className,
}: {
  name: string
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-muted font-medium text-foreground',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
