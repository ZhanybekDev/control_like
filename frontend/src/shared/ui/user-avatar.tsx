import { cn } from '@/shared/lib'

// Initials from a name: first letters of the first two words (e.g. "Курманалиева
// Гульнура" → "КГ"); for a single word, its first two letters ("admin" → "AD").
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

// An avatar: shows the photo at `src` when provided, otherwise the name's
// initials as a coloured circle.
export function UserAvatar({
  name,
  src,
  className,
}: {
  name: string
  // A resolved image URL (e.g. a blob object URL). Omitted → initials.
  src?: string | null
  className?: string
}) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        className={cn(
          'shrink-0 rounded-full bg-muted object-cover',
          className,
        )}
      />
    )
  }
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
