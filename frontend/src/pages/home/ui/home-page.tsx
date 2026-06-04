import { Link } from 'react-router-dom'
import { Heart, RefreshCw, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { StatusBadge, useHealth } from '@/entities/health'

export function HomePage() {
  const { t } = useTranslation()
  const health = useHealth()
  const status = health.isSuccess ? 'ok' : health.isError ? 'error' : 'pending'

  return (
    <section className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('home.title')}</h1>
        <p className="max-w-2xl text-muted-foreground">{t('home.subtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              {t('home.backend_title')}
              <StatusBadge status={status} okLabel={t('common.online')} />
            </CardTitle>
            <CardDescription>
              {status === 'ok'
                ? t('home.backend_ok', { service: health.data?.service ?? '' })
                : status === 'error'
                  ? health.error?.message
                  : t('home.backend_checking')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={() => void health.refetch()}>
              <RefreshCw />
              {t('home.backend_recheck')}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" />
              {t('home.accounts_title')}
            </CardTitle>
            <CardDescription>{t('home.accounts_desc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/accounts">{t('home.accounts_open')}</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Heart className="size-4 text-muted-foreground" />
              {t('home.check_title')}
            </CardTitle>
            <CardDescription>{t('home.check_desc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/check">{t('home.check_open')}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
