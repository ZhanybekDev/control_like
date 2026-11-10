import { Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  PageContainer,
} from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import { InstagramProfileHeader } from '@/widgets/instagram-profile'
import { MonitoredPosts } from '@/widgets/monitored-posts'
import { SubscriptionCheck } from '@/widgets/subscription-check'

// Проверка подписок сотрудников на аккаунт компании — справа в шапке профиля.
function EmployeeSubscriptionsButton() {
  const { t } = useTranslation()
  const { data: accounts } = useAccounts()
  const active = accounts?.filter((account) => account.isActive).length

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Users />
          {t('monitoring.profile.employeeSubscriptions')}
          {active !== undefined ? (
            <span className="text-muted-foreground tabular-nums">{active}</span>
          ) : null}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('monitoring.profile.employeeSubscriptions')}</DialogTitle>
          <DialogDescription>{t('monitoring.subscriptionsHint')}</DialogDescription>
        </DialogHeader>
        <SubscriptionCheck />
      </DialogContent>
    </Dialog>
  )
}

export function MonitoringPage() {
  const { t } = useTranslation()
  return (
    <PageContainer
      title={t('nav.monitoring')}
      description={t('monitoring.subtitle')}
    >
      <div className="space-y-8">
        <InstagramProfileHeader actions={<EmployeeSubscriptionsButton />} />

        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{t('monitoring.trackedPosts')}</h2>
            <p className="text-sm text-muted-foreground">{t('monitoring.postsHint')}</p>
          </div>
          <MonitoredPosts />
        </section>
      </div>
    </PageContainer>
  )
}
