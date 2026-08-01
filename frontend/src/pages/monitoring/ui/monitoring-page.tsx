import { AtSign, Banknote, FileText, Flame, Loader2, Users } from 'lucide-react'
import { Badge, DashboardTile, PageContainer, TileMetric } from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import {
  useInstagramStatus,
  type InstagramStatusKind,
} from '@/entities/instagram'
import { useMonitoredPosts } from '@/entities/monitoring'
import { isScrapeTaskActive, useScrapeTasks } from '@/entities/scraper'
import { InstagramConnectionBody } from '@/features/instagram-connection'
import { SubscriptionCheck } from '@/widgets/subscription-check'
import { MonitoredPosts } from '@/widgets/monitored-posts'
import { ViralVideosPanel } from '@/widgets/viral-videos'
import { FundPanel } from '@/widgets/fund-status'
import { useFundSettings } from '@/entities/fund'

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

function ViralVideosTile() {
  const tasksQuery = useScrapeTasks()
  const tasks = tasksQuery.data ?? []
  const active = tasks.filter(isScrapeTaskActive)

  // With several scrapes in flight a single percentage would be a lie, so show
  // how many are running instead of one task's progress.
  const runningLabel =
    active.length === 1
      ? `идёт сбор · ${active[0].progress}%`
      : `идёт сбор · ${active.length}`

  return (
    <DashboardTile
      icon={Flame}
      title="Виральные видео"
      summary={
        tasksQuery.isPending ? (
          <TileLoader />
        ) : tasksQuery.isError ? (
          // Without this the failed query would fall through to "0 сборов" and
          // read as "no collections yet". Open the tile for the real message.
          <Badge variant="destructive" className="w-fit font-normal">
            Ошибка
          </Badge>
        ) : active.length > 0 ? (
          <Badge variant="secondary" className="w-fit font-normal">
            {runningLabel}
          </Badge>
        ) : (
          <TileMetric value={tasks.length} label="сборов" />
        )
      }
      modalDescription="Поиск виральных Reels в Instagram по хештегу."
      wide
    >
      <ViralVideosPanel />
    </DashboardTile>
  )
}

function FundTile() {
  const settings = useFundSettings()
  const amount = settings.data?.amount ?? null

  return (
    <DashboardTile
      icon={Banknote}
      title="Сбор на дни рождения"
      summary={
        settings.isPending ? (
          <TileLoader />
        ) : settings.isError ? (
          // Как и у виральных видео: упавший запрос не должен читаться как
          // «сбор не настроен» — открой плитку и увидишь настоящую ошибку.
          <Badge variant="destructive" className="w-fit font-normal">
            Ошибка
          </Badge>
        ) : amount === null ? (
          <Badge variant="secondary" className="w-fit font-normal">
            не настроен
          </Badge>
        ) : (
          <TileMetric value={amount} label="сом с человека" />
        )
      }
      modalTitle="Сбор на дни рождения"
      modalDescription="Сумма, QR для оплаты и кто скинулся в этом месяце."
      wide
    >
      <FundPanel />
    </DashboardTile>
  )
}

export function MonitoringPage() {
  return (
    <PageContainer
      title="Мониторинг"
      description="Подключение к Instagram, проверка подписок, отслеживаемые посты и виральные видео."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <InstagramTile />
        <SubscriptionsTile />
        <PostsTile />
        <ViralVideosTile />
        <FundTile />
      </div>
    </PageContainer>
  )
}
