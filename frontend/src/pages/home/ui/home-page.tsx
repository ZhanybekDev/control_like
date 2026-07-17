import { Link } from 'react-router-dom'
import { Heart, Inbox, RefreshCw, Users } from 'lucide-react'
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { StatusBadge, useHealth } from '@/entities/health'
import { InstagramConnectionCard } from '@/features/instagram-connection'

export function HomePage() {
  const health = useHealth()
  const status = health.isSuccess ? 'ok' : health.isError ? 'error' : 'pending'

  return (
    <section className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Control Like</h1>
        <p className="max-w-2xl text-muted-foreground">Проверяй, кто из списка инстаграм-аккаунтов поставил лайк под нужным постом. Управляй списком логинов, вставляй ссылку на пост — и получай результат.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              Backend
              <StatusBadge status={status} okLabel="онлайн" />
            </CardTitle>
            <CardDescription>
              {status === 'ok'
                ? `Соединение с ${health.data?.service ?? ''} установлено`
                : status === 'error'
                  ? health.error?.message
                  : 'Проверяю соединение…'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={() => void health.refetch()}>
              <RefreshCw />
              Проверить снова
            </Button>
          </CardContent>
        </Card>

        <InstagramConnectionCard />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" />
              Аккаунты
            </CardTitle>
            <CardDescription>Список инстаграм-логинов, которые участвуют в проверке лайков.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/accounts">Открыть список</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Heart className="size-4 text-muted-foreground" />
              Мониторинг
            </CardTitle>
            <CardDescription>Отслеживай посты и смотри, кто из аккаунтов поставил лайк.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/monitoring">Открыть мониторинг</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Inbox className="size-4 text-muted-foreground" />
              Заявки
            </CardTitle>
            <CardDescription>Заявки на добавление аккаунтов от сотрудников.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/submissions">Открыть заявки</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
