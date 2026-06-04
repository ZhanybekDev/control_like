<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { Check, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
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
import { useAccountsStore } from '@/stores/accounts'
import type { Account } from '@/api/accounts'

const store = useAccountsStore()
const { accounts, loading, error } = storeToRefs(store)

const newAccount = reactive({ username: '', fullName: '' })
const submitting = ref(false)

const editingId = ref<number | null>(null)
const editDraft = reactive({ username: '', fullName: '' })

onMounted(() => {
  void store.fetchAll()
})

async function addAccount() {
  const username = newAccount.username.trim()
  if (!username) return

  submitting.value = true
  const ok = await store.create({
    username,
    fullName: newAccount.fullName.trim() || undefined,
  })
  submitting.value = false

  if (ok) {
    newAccount.username = ''
    newAccount.fullName = ''
  }
}

function startEdit(account: Account) {
  editingId.value = account.id
  editDraft.username = account.username
  editDraft.fullName = account.fullName ?? ''
}

function cancelEdit() {
  editingId.value = null
}

async function saveEdit(id: number) {
  const ok = await store.update(id, {
    username: editDraft.username.trim(),
    fullName: editDraft.fullName.trim() || undefined,
  })
  if (ok) editingId.value = null
}

async function toggleActive(account: Account) {
  await store.update(account.id, { isActive: !account.isActive })
}

async function removeAccount(account: Account) {
  if (!confirm(`Удалить @${account.username}?`)) return
  await store.remove(account.id)
}
</script>

<template>
  <section class="space-y-6">
    <div class="space-y-1">
      <h1 class="text-2xl font-semibold tracking-tight">Аккаунты</h1>
      <p class="text-muted-foreground">
        Инстаграм-логины, которые будем проверять на лайк под постом.
      </p>
    </div>

    <Card>
      <CardHeader>
        <CardTitle class="text-base">Добавить аккаунт</CardTitle>
        <CardDescription>Укажи username (без @) и опционально имя.</CardDescription>
      </CardHeader>
      <CardContent>
        <form class="flex flex-col gap-4 sm:flex-row sm:items-end" @submit.prevent="addAccount">
          <div class="flex-1 space-y-1.5">
            <Label for="username">Username</Label>
            <Input id="username" v-model="newAccount.username" placeholder="john.doe" />
          </div>
          <div class="flex-1 space-y-1.5">
            <Label for="fullName">Имя</Label>
            <Input id="fullName" v-model="newAccount.fullName" placeholder="John Doe" />
          </div>
          <Button type="submit" :disabled="submitting || !newAccount.username.trim()">
            <Plus />
            {{ submitting ? 'Добавляю…' : 'Добавить' }}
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

    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2 text-base">
          Список
          <Badge variant="secondary" class="font-normal">{{ accounts.length }}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div v-if="loading" class="space-y-3">
          <Skeleton v-for="n in 3" :key="n" class="h-10 w-full" />
        </div>

        <p v-else-if="accounts.length === 0" class="py-8 text-center text-muted-foreground">
          Пока нет ни одного аккаунта. Добавь первый сверху.
        </p>

        <Table v-else>
          <TableHeader>
            <TableRow>
              <TableHead>Аккаунт</TableHead>
              <TableHead class="w-32">Статус</TableHead>
              <TableHead class="w-40 text-right">Действия</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="account in accounts" :key="account.id">
              <template v-if="editingId === account.id">
                <TableCell colspan="3">
                  <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input v-model="editDraft.username" class="sm:max-w-48" placeholder="username" />
                    <Input v-model="editDraft.fullName" class="sm:max-w-48" placeholder="имя" />
                    <div class="flex gap-2 sm:ml-auto">
                      <Button size="sm" @click="saveEdit(account.id)">
                        <Check />
                        Сохранить
                      </Button>
                      <Button size="sm" variant="ghost" @click="cancelEdit">
                        <X />
                        Отмена
                      </Button>
                    </div>
                  </div>
                </TableCell>
              </template>

              <template v-else>
                <TableCell>
                  <div class="flex flex-col">
                    <span class="font-medium">@{{ account.username }}</span>
                    <span v-if="account.fullName" class="text-sm text-muted-foreground">
                      {{ account.fullName }}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div class="flex items-center gap-2">
                    <Switch
                      :model-value="account.isActive"
                      @update:model-value="toggleActive(account)"
                    />
                    <Badge :variant="account.isActive ? 'secondary' : 'outline'" class="font-normal">
                      {{ account.isActive ? 'Активен' : 'Выключен' }}
                    </Badge>
                  </div>
                </TableCell>
                <TableCell class="text-right">
                  <div class="flex justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" aria-label="Изменить" @click="startEdit(account)">
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      class="text-destructive hover:text-destructive"
                      aria-label="Удалить"
                      @click="removeAccount(account)"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </TableCell>
              </template>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </section>
</template>
