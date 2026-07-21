import { AtSign, FileText, Inbox, Loader2, Users } from 'lucide-react'
import { Badge, PageContainer } from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import {
  useInstagramStatus,
  type InstagramStatusKind,
} from '@/entities/instagram'
import { useMonitoredPosts } from '@/entities/monitoring'
import { useSubmissions } from '@/entities/submission'
import { InstagramConnectionBody } from '@/features/instagram-connection'
import { SubscriptionCheck } from '@/widgets/subscription-check'
import { SubmissionsReview } from '@/widgets/submissions-review'
import { MonitoredPosts } from '@/widgets/monitored-posts'
import { DashboardTile, TileMetric } from './dashboard-tile'

const INSTAGRAM_STATUS: Record<
  InstagramStatusKind,
  { label: string; variant: 'secondary' | 'destructive' }
> = {
  ok: { label: 'Подключено', variant: 'secondary' },
  expired: { label: 'Сессия истекла', variant: 'destructive' },
  error: { label: 'Ошибка', variant: 'destructive' },
}

const TileLoader = () => (
  <Loader2 className="size-5 animate-spin text-muted-foreground" />
)

function InstagramTile() {
  const status = useInstagramStatus()
  const kind = status.data?.status

  return (
    <DashboardTile
      icon={AtSign}
      title="Instagram"
      summary={
        status.isPending ? (
          <TileLoader />
        ) : kind ? (
          <Badge
            variant={INSTAGRAM_STATUS[kind].variant}
            className="w-fit font-normal"
          >
            {INSTAGRAM_STATUS[kind].label}
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )
      }
    >
      <InstagramConnectionBody />
    </DashboardTile>
  )
}

function SubmissionsTile() {
  const submissions = useSubmissions()
  const pending = (submissions.data ?? []).filter(
    (item) => item.status === 'pending',
  ).length

  return (
    <DashboardTile
      icon={Inbox}
      title="Заявки"
      summary={
        submissions.isPending ? (
          <TileLoader />
        ) : (
          <TileMetric value={pending} label="на модерации" />
        )
      }
      modalDescription="Заявки на добавление пользователей. Подтверди или отклони."
    >
      <SubmissionsReview />
    </DashboardTile>
  )
}

function SubscriptionsTile() {
  const { data: accounts, isLoading } = useAccounts()
  const active = (accounts ?? []).filter((account) => account.isActive).length

  return (
    <DashboardTile
      icon={Users}
      title="Подписки"
      summary={
        isLoading ? (
          <TileLoader />
        ) : (
          <TileMetric value={active} label="активных" />
        )
      }
      modalDescription="Кто из пользователей подписан на @ssi.gp.kg. Проверка — по каждому."
    >
      <SubscriptionCheck />
    </DashboardTile>
  )
}

function PostsTile() {
  const posts = useMonitoredPosts()
  const count = posts.data?.length ?? 0

  return (
    <DashboardTile
      icon={FileText}
      title="Посты"
      summary={
        posts.isPending ? (
          <TileLoader />
        ) : (
          <TileMetric value={count} label="постов" />
        )
      }
      modalTitle="Отслеживаемые посты"
      modalDescription="Посты под мониторингом лайков."
      wide
      param="posts"
    >
      <MonitoredPosts />
    </DashboardTile>
  )
}

export function MonitoringPage() {
  return (
    <PageContainer
      title="Мониторинг"
      description="Подключение к Instagram, заявки, проверка подписок и отслеживаемые посты."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <InstagramTile />
        <SubmissionsTile />
        <SubscriptionsTile />
        <PostsTile />
      </div>
    </PageContainer>
  )
}
