<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { CheckCircle2, Heart, Loader2, RefreshCw, Users, XCircle } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useHealthStore } from '@/stores/health'

const health = useHealthStore()

onMounted(() => {
  void health.check()
})
</script>

<template>
  <section class="space-y-8">
    <div class="space-y-2">
      <h1 class="text-3xl font-semibold tracking-tight">Control Like</h1>
      <p class="max-w-2xl text-muted-foreground">
        Проверяй, кто из списка инстаграм-аккаунтов поставил лайк под нужным постом.
        Управляй списком логинов, вставляй ссылку на пост — и получай результат.
      </p>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center justify-between text-base">
            Backend
            <Badge
              :variant="health.status === 'ok' ? 'secondary' : 'outline'"
              class="font-normal"
            >
              <CheckCircle2 v-if="health.status === 'ok'" class="text-emerald-500" />
              <XCircle v-else-if="health.status === 'error'" class="text-destructive" />
              <Loader2 v-else class="animate-spin" />
              {{ health.status === 'ok' ? 'online' : health.status }}
            </Badge>
          </CardTitle>
          <CardDescription>
            {{
              health.status === 'ok'
                ? `Соединение с ${health.service} установлено`
                : health.status === 'error'
                  ? health.error
                  : 'Проверяю соединение…'
            }}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" @click="health.check()">
            <RefreshCw />
            Проверить снова
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <Users class="size-4 text-muted-foreground" />
            Аккаунты
          </CardTitle>
          <CardDescription>
            Список инстаграм-логинов, которые участвуют в проверке лайков.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button as-child size="sm">
            <RouterLink to="/accounts">Открыть список</RouterLink>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <Heart class="size-4 text-muted-foreground" />
            Проверка лайков
          </CardTitle>
          <CardDescription>
            Вставь ссылку на пост и узнай, кто из аккаунтов поставил лайк.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button as-child size="sm">
            <RouterLink to="/check">Проверить пост</RouterLink>
          </Button>
        </CardContent>
      </Card>
    </div>
  </section>
</template>
