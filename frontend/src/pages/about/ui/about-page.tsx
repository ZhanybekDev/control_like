import { useTranslation } from 'react-i18next'
import { Card, CardContent } from '@/shared/ui'

export function AboutPage() {
  const { t } = useTranslation()
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('about.title')}</h1>
      <Card>
        <CardContent className="pt-6">
          <p className="max-w-2xl text-muted-foreground">{t('about.body')}</p>
        </CardContent>
      </Card>
    </section>
  )
}
