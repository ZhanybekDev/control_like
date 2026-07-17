import { Loader2, TriangleAlert } from 'lucide-react'
import { useInstagramCookies } from '@/entities/instagram'
import { InstagramCookiesEditor } from './instagram-cookies-editor'

interface Props {
  // The dialog is mounted only while open; gate the prefill fetch on it.
  open: boolean
  onSuccess: () => void
}

export function InstagramCookiesForm({ open, onSuccess }: Props) {
  const cookies = useInstagramCookies(open)

  if (cookies.isPending) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (cookies.isError) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {cookies.error.message}
      </p>
    )
  }

  return <InstagramCookiesEditor initial={cookies.data} onSuccess={onSuccess} />
}
