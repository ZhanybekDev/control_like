import { Card, CardContent, PageContainer } from '@/shared/ui'

export function AboutPage() {
  return (
    <PageContainer title="О сервисе">
      <Card>
        <CardContent className="pt-6">
          <p className="max-w-2xl text-muted-foreground">
            SSI — инструмент для проверки лайков под постами Instagram по
            списку отслеживаемых пользователей. Фронтенд на React +
            Feature-Sliced Design, бэкенд на NestJS.
          </p>
        </CardContent>
      </Card>
    </PageContainer>
  )
}
