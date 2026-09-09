import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, ShieldCheck, TriangleAlert, UserRound } from 'lucide-react'
import { Badge, Card, PageContainer, UserAvatar } from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib'
import { useMyProfile } from '@/entities/user'
import { AccountAvatar, useMyAccount } from '@/entities/account'
import { ProfileCard } from './profile-card'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function ProfileStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="bg-card px-6 py-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  )
}

export function AboutMePage() {
  const { t } = useTranslation()
  const profileQuery = useMyProfile()
  const accountQuery = useMyAccount()

  const profile = profileQuery.data
  const isLoading = profileQuery.isLoading || accountQuery.isLoading
  const error = profileQuery.error ?? accountQuery.error

  return (
    <PageContainer
      title={t('profile.title')}
      description={t('profile.subtitle')}
    >
      {isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" /> {error.message}
        </div>
      ) : profile ? (
        <Card className="overflow-hidden pt-0">
          <div className="flex flex-col items-center gap-4 border-b bg-muted/40 px-6 py-6 text-center sm:flex-row sm:text-left">
            {/* Шапка только показывает. Меняется фото в форме под карандашом:
                кнопки рядом с именем висели бы и у того, кто просто смотрит. */}
            {accountQuery.data ? (
              <AccountAvatar
                account={accountQuery.data}
                className="size-16 text-xl"
                zoomable
              />
            ) : (
              <UserAvatar name={profile.username} className="size-16 text-xl" />
            )}
            <div className="flex flex-col items-center gap-1.5 sm:items-start">
              <h2 className="text-xl font-semibold tracking-tight">
                {accountQuery.data?.fullName || profile.username}
              </h2>
              {accountQuery.data?.fullName ? (
                <p className="text-sm text-muted-foreground">
                  {profile.username}
                </p>
              ) : null}
              <Badge
                variant={profile.isSuperuser ? 'secondary' : 'outline'}
                className="font-normal"
              >
                {profile.isSuperuser ? <ShieldCheck /> : <UserRound />}
                {profile.roleName}
              </Badge>
            </div>
          </div>

          {accountQuery.data ? (
            <ProfileCard
              account={accountQuery.data}
              roleLabel={profile.roleName}
              joinedAtLabel={formatDate(profile.createdAt)}
            />
          ) : (
            <dl className="grid grid-cols-1 gap-px bg-border/60 sm:grid-cols-3">
              <ProfileStat label={t('profile.login')} value={profile.username} />
              <ProfileStat label={t('profile.role')} value={profile.roleName} />
              <ProfileStat
                label={t('profile.joinedAt')}
                value={formatDate(profile.createdAt)}
              />
              <div className="bg-card px-6 py-4 sm:col-span-3">
                <p className="text-sm text-muted-foreground">
                  {t('profile.notLinked')}
                </p>
              </div>
            </dl>
          )}
        </Card>
      ) : null}
    </PageContainer>
  )
}
