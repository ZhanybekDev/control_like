import { AtSign, Banknote, FileText, Flame, Loader2, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
  { labelKey: string; variant: 'secondary' | 'destructive' }
> = {
  ok: { labelKey: 'monitoring.status.ok', variant: 'secondary' },
  expired: { labelKey: 'monitoring.status.expired', variant: 'destructive' },
  error: { labelKey: 'monitoring.status.error', variant: 'destructive' },
}

const TileLoader = () => (
  <Loader2 className="size-5 animate-spin text-muted-foreground" />
)

function InstagramTile() {
  const { t } = useTranslation()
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
            {t(INSTAGRAM_STATUS[kind].labelKey)}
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
  const { t } = useTranslation()
  const { data: accounts, isLoading } = useAccounts()
  const active = (accounts ?? []).filter((account) => account.isActive).length

  return (
    <DashboardTile
      icon={Users}
      title={t('monitoring.subscriptions')}
      summary={
        isLoading ? (
          <TileLoader />
        ) : (
          <TileMetric value={active} label={t('monitoring.activeCount')} />
        )
      }
      modalDescription={t('monitoring.subscriptionsHint')}
    >
      <SubscriptionCheck />
    </DashboardTile>
  )
}

function PostsTile() {
  const { t } = useTranslation()
  const posts = useMonitoredPosts()
  const count = posts.data?.length ?? 0

  return (
    <DashboardTile
      icon={FileText}
      title={t('monitoring.posts')}
      summary={
        posts.isPending ? (
          <TileLoader />
        ) : (
          <TileMetric value={count} label={t('monitoring.postsCount')} />
        )
      }
      modalTitle={t('monitoring.trackedPosts')}
      modalDescription={t('monitoring.postsHint')}
      wide
      param="posts"
    >
      <MonitoredPosts />
    </DashboardTile>
  )
}

function ViralVideosTile() {
  const { t } = useTranslation()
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
      title={t('monitoring.viral')}
      summary={
        tasksQuery.isPending ? (
          <TileLoader />
        ) : tasksQuery.isError ? (
          // Without this the failed query would fall through to "0 сборов" and
          // read as "no collections yet". Open the tile for the real message.
          <Badge variant="destructive" className="w-fit font-normal">
            {t('monitoring.status.error')}
          </Badge>
        ) : active.length > 0 ? (
          <Badge variant="secondary" className="w-fit font-normal">
            {runningLabel}
          </Badge>
        ) : (
          <TileMetric value={tasks.length} label={t('fund.collections')} />
        )
      }
      modalDescription={t('monitoring.viralHint')}
      wide
    >
      <ViralVideosPanel />
    </DashboardTile>
  )
}

function FundTile() {
  const { t } = useTranslation()
  const settings = useFundSettings()
  const amount = settings.data?.amount ?? null

  return (
    <DashboardTile
      icon={Banknote}
      title={t('fund.title')}
      summary={
        settings.isPending ? (
          <TileLoader />
        ) : settings.isError ? (
          // Как и у виральных видео: упавший запрос не должен читаться как
          // «сбор не настроен» — открой плитку и увидишь настоящую ошибку.
          <Badge variant="destructive" className="w-fit font-normal">
            {t('monitoring.status.error')}
          </Badge>
        ) : amount === null ? (
          <Badge variant="secondary" className="w-fit font-normal">
            не настроен
          </Badge>
        ) : (
          <TileMetric value={amount} label={t('fund.perPerson')} />
        )
      }
      modalTitle={t('fund.title')}
      modalDescription={t('fund.hint')}
      wide
    >
      <FundPanel />
    </DashboardTile>
  )
}

export function MonitoringPage() {
  const { t } = useTranslation()
  return (
    <PageContainer
      title={t('nav.monitoring')}
      description={t('monitoring.subtitle')}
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
