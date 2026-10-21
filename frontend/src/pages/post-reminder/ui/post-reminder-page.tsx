import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMonitoredPost, MonitoredThumbnail } from '@/entities/monitoring'
import { Button, Card, CardContent, PageContainer } from '@/shared/ui'

export function PostReminderPage() {
  const { t } = useTranslation()
  const id = Number(useParams().id)
  const post = useMonitoredPost(id)
  const url = post.data?.postUrl
  let instagram: string | undefined
  if (url) {
    try {
      const parsed = new URL(url)
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'www.instagram.com' || parsed.hostname === 'instagram.com')
      )
        instagram = parsed.href
    } catch {
      instagram = undefined
    }
  }
  return (
    <PageContainer title={t('notifications.message.postTitle')}>
      {post.isPending ? <p role="status">{t('notifications.message.loading')}</p> : null}
      {post.isError ? (
        <div role="alert" className="space-y-3">
          <p>{t('notifications.message.unavailable')}</p>
          <Button onClick={() => void post.refetch()}>{t('common.retry')}</Button>
        </div>
      ) : null}
      {post.data ? (
        <Card className="max-w-2xl">
          <CardContent className="space-y-5 pt-6">
            {post.data.hasThumbnail ? (
              <MonitoredThumbnail
                id={id}
                hasThumbnail
                version={post.data.lastCheckedAt}
                className="max-h-96 w-full rounded-lg object-contain"
              />
            ) : null}
            {post.data.caption ? (
              <p className="whitespace-pre-wrap break-words">{post.data.caption}</p>
            ) : null}
            {instagram ? (
              <Button asChild>
                <a href={instagram} target="_blank" rel="noopener noreferrer">
                  {t('notifications.message.openPost')}
                </a>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </PageContainer>
  )
}
