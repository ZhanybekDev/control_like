import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { CheckLikesForm } from '@/features/check-likes'
import { LikesResult } from '@/widgets/likes-result'
import type { LikeCheckResult } from '@/entities/like-check'

export function CheckPage() {
  const { t } = useTranslation()
  const [result, setResult] = useState<LikeCheckResult | null>(null)

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('check.title')}</h1>
        <p className="text-muted-foreground">{t('check.subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('check.post_title')}</CardTitle>
          <CardDescription>{t('check.post_desc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <CheckLikesForm onResult={setResult} />
        </CardContent>
      </Card>

      {result ? <LikesResult result={result} /> : null}
    </section>
  )
}
