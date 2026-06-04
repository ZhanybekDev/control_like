<script setup lang="ts">
import { ref } from 'vue'
import { Check, Loader2, Search, TriangleAlert, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { likesApi, type LikeCheckResult } from '@/api/likes'
import { ApiError } from '@/api/http'

const postUrl = ref('')
const loading = ref(false)
const error = ref<string | null>(null)
const result = ref<LikeCheckResult | null>(null)

async function runCheck() {
  const url = postUrl.value.trim()
  if (!url) return

  loading.value = true
  error.value = null
  try {
    result.value = await likesApi.check(url)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Неизвестная ошибка'
    result.value = null
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <section class="space-y-6">
    <div class="space-y-1">
      <h1 class="text-2xl font-semibold tracking-tight">Проверка лайков</h1>
      <p class="text-muted-foreground">
        Вставь ссылку на пост — проверим, кто из активных аккаунтов поставил лайк.
      </p>
    </div>

    <Card>
      <CardHeader>
        <CardTitle class="text-base">Пост</CardTitle>
        <CardDescription>
          Ссылка вида https://www.instagram.com/p/XXXX/ или /reel/XXXX/
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form class="flex flex-col gap-3 sm:flex-row" @submit.prevent="runCheck">
          <Input
            v-model="postUrl"
            class="flex-1"
            placeholder="https://www.instagram.com/p/XXXX/"
          />
          <Button type="submit" :disabled="loading || !postUrl.trim()">
            <Loader2 v-if="loading" class="animate-spin" />
            <Search v-else />
            {{ loading ? 'Проверяю…' : 'Проверить' }}
          </Button>
        </form>

        <div
          v-if="error"
          class="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <TriangleAlert class="size-4" />
          {{ error }}
        </div>
      </CardContent>
    </Card>

    <Card v-if="result">
      <CardHeader>
        <CardTitle class="flex flex-wrap items-center gap-2 text-base">
          Результат
          <Badge variant="secondary" class="font-normal">
            {{ result.likedCount }} из {{ result.checked }} лайкнули
          </Badge>
        </CardTitle>
        <CardDescription>
          Всего лайков у поста: {{ result.totalLikes }}.
          <span v-if="result.likersFetched < result.totalLikes">
            Instagram отдал {{ result.likersFetched }} лайкнувших — при большом числе
            лайков часть пользователей может не попасть в выборку.
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p v-if="result.checked === 0" class="py-6 text-center text-muted-foreground">
          Нет активных аккаунтов для проверки. Добавь их на странице «Аккаунты».
        </p>

        <Table v-else>
          <TableHeader>
            <TableRow>
              <TableHead>Аккаунт</TableHead>
              <TableHead class="w-32 text-right">Лайк</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="item in result.results" :key="item.id">
              <TableCell>
                <div class="flex flex-col">
                  <span class="font-medium">@{{ item.username }}</span>
                  <span v-if="item.fullName" class="text-sm text-muted-foreground">
                    {{ item.fullName }}
                  </span>
                </div>
              </TableCell>
              <TableCell class="text-right">
                <Badge
                  :variant="item.liked ? 'secondary' : 'outline'"
                  class="font-normal"
                  :class="item.liked ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"
                >
                  <Check v-if="item.liked" />
                  <X v-else />
                  {{ item.liked ? 'Да' : 'Нет' }}
                </Badge>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </section>
</template>
