import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Home } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/ui'

/**
 * Адрес, которого в приложении нет (старая ссылка, опечатка, удалённый раздел).
 *
 * Стоит вне оболочки и без проверки входа: по старой публичной ссылке может
 * прийти человек без учётки, и форма входа вместо объяснения его бы запутала.
 * «На главную» ведёт на `/` — незалогиненного оттуда штатно отправит на вход.
 */
export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-3 text-center">
          <img src="/logo.png" alt="SSI" className="mx-auto size-16 object-contain" />
          <p className="text-4xl font-semibold tabular-nums text-muted-foreground">404</p>
          <CardTitle className="text-xl">{t('notFound.title')}</CardTitle>
          <CardDescription>{t('notFound.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link to="/" replace>
              <Home />
              {t('notFound.toHome')}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
