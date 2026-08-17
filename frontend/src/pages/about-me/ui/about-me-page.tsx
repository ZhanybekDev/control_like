import { type ReactNode } from 'react'
import { Loader2, ShieldCheck, TriangleAlert, UserRound } from 'lucide-react'
import { Badge, Card, PageContainer, UserAvatar } from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib'
import { useMyProfile, type UserRole } from '@/entities/user'
import { AccountAvatar, useMyAccount } from '@/entities/account'
import { MyContractCard } from './my-contract-card'
import { ProfileCard } from './profile-card'

const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Администратор',
  hr: 'Кадровик',
  user: 'Пользователь',
}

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
  const profileQuery = useMyProfile()
  const accountQuery = useMyAccount()

  const profile = profileQuery.data
  const isLoading = profileQuery.isLoading || accountQuery.isLoading
  const error = profileQuery.error ?? accountQuery.error

  return (
    <PageContainer
      title="Обо мне"
      description="Информация о вашей учётной записи."
    >
      {isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Загрузка…
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" /> {error.message}
        </div>
      ) : profile ? (
        <div className="space-y-4">
          {/* Срок собственного контракта — выше карточки: о его конце не помнит
              и сам контрактник, поэтому он должен попадаться на глаза первым. */}
          <MyContractCard />
          <Card className="overflow-hidden pt-0">
          <div className="flex flex-col items-center gap-4 border-b bg-muted/40 px-6 py-6 text-center sm:flex-row sm:text-left">
            {accountQuery.data ? (
              <AccountAvatar
                account={accountQuery.data}
                className="size-16 text-xl"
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
                variant={profile.role === 'admin' ? 'secondary' : 'outline'}
                className="font-normal"
              >
                {profile.role === 'admin' ? <ShieldCheck /> : <UserRound />}
                {ROLE_LABEL[profile.role]}
              </Badge>
            </div>
          </div>

          {accountQuery.data ? (
            <ProfileCard
              account={accountQuery.data}
              roleLabel={ROLE_LABEL[profile.role]}
              joinedAtLabel={formatDate(profile.createdAt)}
            />
          ) : (
            <dl className="grid grid-cols-1 gap-px bg-border/60 sm:grid-cols-3">
              <ProfileStat label="Логин" value={profile.username} />
              <ProfileStat label="Роль" value={ROLE_LABEL[profile.role]} />
              <ProfileStat
                label="В системе с"
                value={formatDate(profile.createdAt)}
              />
              <div className="bg-card px-6 py-4 sm:col-span-3">
                <p className="text-sm text-muted-foreground">
                  Профиль не привязан к аккаунту.
                </p>
              </div>
            </dl>
          )}
          </Card>
        </div>
      ) : null}
    </PageContainer>
  )
}
