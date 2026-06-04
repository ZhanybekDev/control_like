<script setup lang="ts">
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
</script>

<template>
  <section class="space-y-6">
    <div class="space-y-1">
      <h1 class="text-2xl font-semibold tracking-tight">О проекте</h1>
      <p class="text-muted-foreground">Control Like — инструмент проверки лайков в Instagram.</p>
    </div>

    <Card>
      <CardHeader>
        <CardTitle class="text-base">Как это работает</CardTitle>
        <CardDescription>Коротко о процессе</CardDescription>
      </CardHeader>
      <CardContent class="space-y-2 text-sm text-muted-foreground">
        <p>1. Ведёшь список инстаграм-логинов на странице «Аккаунты».</p>
        <p>2. Вставляешь ссылку на пост.</p>
        <p>3. Система проходит по активным логинам и проверяет, кто поставил лайк.</p>
      </CardContent>
    </Card>
  </section>
</template>
