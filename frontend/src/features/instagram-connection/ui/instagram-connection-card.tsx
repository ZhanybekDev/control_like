import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  TriangleAlert,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useInstagramModalStore } from '@/shared/store'
import { useInstagramStatus } from '@/entities/instagram'

interface BadgeView {
  variant: 'secondary' | 'outline'
  Icon: LucideIcon
  iconClass: string
  spin?: boolean
  label: string
  description: string
}

export function InstagramConnectionCard() {
  const status = useInstagramStatus()
  const setOpen = useInstagramModalStore((state) => state.setOpen)
  const kind = status.data?.status

  let view: BadgeView = {
    variant: 'outline',
    Icon: Loader2,
    iconClass: 'text-muted-foreground',
    spin: true,
    label: 'Проверка',
    description: 'Проверяю сессию…',
  }

  if (!status.isPending) {
    if (status.isError) {
      view = {
        variant: 'outline',
        Icon: XCircle,
        iconClass: 'text-destructive',
        label: 'Недоступно',
        description: status.error.message,
      }
    } else if (kind === 'ok' && status.data?.username) {
      view = {
        variant: 'secondary',
        Icon: CheckCircle2,
        iconClass: 'text-emerald-500',
        label: `@${status.data.username}`,
        description: 'Сессия активна — лайки можно проверять.',
      }
    } else if (kind === 'expired') {
      view = {
        variant: 'outline',
        Icon: XCircle,
        iconClass: 'text-destructive',
        label: 'Истекла',
        description: 'Сессия истекла — обнови cookie.',
      }
    } else if (kind === 'error') {
      view = {
        variant: 'outline',
        Icon: TriangleAlert,
        iconClass: 'text-amber-500',
        label: 'Ошибка',
        description: status.data?.message ?? 'Не удалось проверить сессию.',
      }
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          Instagram
          <Badge variant={view.variant} className="font-normal">
            <view.Icon
              className={cn(view.iconClass, view.spin && 'animate-spin')}
            />
            <span className="max-w-[14ch] truncate">{view.label}</span>
          </Badge>
        </CardTitle>
        <CardDescription>{view.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void status.refetch()}
          disabled={status.isFetching}
        >
          <RefreshCw className={cn(status.isFetching && 'animate-spin')} />
          Проверить снова
        </Button>
        <Button size="sm" onClick={() => setOpen(true)}>
          <KeyRound />
          Обновить cookie
        </Button>
      </CardContent>
    </Card>
  )
}
