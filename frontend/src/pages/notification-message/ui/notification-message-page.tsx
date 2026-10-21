import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useCurrentUser } from '@/entities/session'
import { apiGet } from '@/shared/api'
import { Button, Card, CardContent, PageContainer } from '@/shared/ui'

interface PersonalMessage {
  id: number
  title: string
  body: string
  link: string
}

export function NotificationMessagePage() {
  const { t } = useTranslation()
  const id = Number(useParams().id)
  const userId = useCurrentUser().data?.id
  const message = useQuery({
    queryKey: ['personal-message', userId, id],
    queryFn: ({ signal }) => apiGet<PersonalMessage>(`/notifications/messages/${id}`, { signal }),
    enabled: !!userId && Number.isSafeInteger(id) && id > 0,
    retry: false,
    gcTime: 0,
  })
  const link = message.data?.link
  const canOpen = link && link.startsWith('/') && !link.startsWith('//') && link !== '/'
  return (
    <PageContainer title={message.data?.title ?? t('notifications.message.title')}>
      {message.isPending ? <p role="status">{t('notifications.message.loading')}</p> : null}
      {message.isError ? (
        <div role="alert" className="space-y-3">
          <p>{t('notifications.message.unavailable')}</p>
          <Button onClick={() => void message.refetch()}>{t('common.retry')}</Button>
        </div>
      ) : null}
      {message.data ? (
        <Card>
          <CardContent className="space-y-6 pt-6">
            <p className="whitespace-pre-wrap break-words">{message.data.body}</p>
            {canOpen ? (
              <Button asChild>
                <Link to={link}>{t('notifications.message.openEvent')}</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </PageContainer>
  )
}
