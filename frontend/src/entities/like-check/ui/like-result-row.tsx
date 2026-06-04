import { Check, X } from 'lucide-react'
import { Badge, TableCell, TableRow } from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { LikeCheckResultItem } from '../model/types'

export function LikeResultRow({
  item,
  yesLabel,
  noLabel,
}: {
  item: LikeCheckResultItem
  yesLabel: string
  noLabel: string
}) {
  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">@{item.username}</span>
          {item.fullName ? (
            <span className="text-sm text-muted-foreground">{item.fullName}</span>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="text-right">
        <Badge
          variant={item.liked ? 'secondary' : 'outline'}
          className={cn(
            'font-normal',
            item.liked ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
          )}
        >
          {item.liked ? <Check /> : <X />}
          {item.liked ? yesLabel : noLabel}
        </Badge>
      </TableCell>
    </TableRow>
  )
}
