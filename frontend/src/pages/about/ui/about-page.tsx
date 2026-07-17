import { Card, CardContent } from '@/shared/ui'

export function AboutPage() {
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">О сервисе</h1>
      <Card>
        <CardContent className="pt-6">
          <p className="max-w-2xl text-muted-foreground">Control Like — инструмент для проверки лайков под постами Instagram по списку отслеживаемых аккаунтов. Фронтенд на React + Feature-Sliced Design, бэкенд на NestJS.</p>
        </CardContent>
      </Card>
    </section>
  )
}
