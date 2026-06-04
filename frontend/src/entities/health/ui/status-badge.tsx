import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { Badge } from '@/shared/ui'

type Status = 'pending' | 'ok' | 'error'

export function StatusBadge({ status, okLabel }: { status: Status; okLabel: string }) {
  return (
    <Badge variant={status === 'ok' ? 'secondary' : 'outline'} className="font-normal">
      {status === 'ok' ? (
        <CheckCircle2 className="text-emerald-500" />
      ) : status === 'error' ? (
        <XCircle className="text-destructive" />
      ) : (
        <Loader2 className="animate-spin" />
      )}
      {status === 'ok' ? okLabel : status}
    </Badge>
  )
}
