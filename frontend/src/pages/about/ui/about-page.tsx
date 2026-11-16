import { Card, CardContent, PageContainer } from '@/shared/ui'
import { useTranslation } from 'react-i18next'

export function AboutPage() {
  const { t } = useTranslation()
  return (
    <PageContainer title={t('about.title')}>
      <Card>
        <CardContent className="pt-6">
          <p className="max-w-2xl text-muted-foreground">
            {t('about.ssiInstrumentDlyaProverki')}
          </p>
        </CardContent>
      </Card>
    </PageContainer>
  )
}
