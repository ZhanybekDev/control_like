import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  accountsApi,
  type Account,
  type CreateAccountPayload,
  type UpdateAccountPayload,
} from '@/api/accounts'
import { ApiError } from '@/api/http'

const toMessage = (e: unknown): string =>
  e instanceof ApiError ? e.message : 'Unexpected error'

export const useAccountsStore = defineStore('accounts', () => {
  const accounts = ref<Account[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function fetchAll() {
    loading.value = true
    error.value = null
    try {
      accounts.value = await accountsApi.list()
    } catch (e) {
      error.value = toMessage(e)
    } finally {
      loading.value = false
    }
  }

  async function create(payload: CreateAccountPayload): Promise<boolean> {
    error.value = null
    try {
      const created = await accountsApi.create(payload)
      accounts.value = [created, ...accounts.value]
      return true
    } catch (e) {
      error.value = toMessage(e)
      return false
    }
  }

  async function update(id: number, payload: UpdateAccountPayload): Promise<boolean> {
    error.value = null
    try {
      const updated = await accountsApi.update(id, payload)
      accounts.value = accounts.value.map((a) => (a.id === id ? updated : a))
      return true
    } catch (e) {
      error.value = toMessage(e)
      return false
    }
  }

  async function remove(id: number): Promise<boolean> {
    error.value = null
    try {
      await accountsApi.remove(id)
      accounts.value = accounts.value.filter((a) => a.id !== id)
      return true
    } catch (e) {
      error.value = toMessage(e)
      return false
    }
  }

  return { accounts, loading, error, fetchAll, create, update, remove }
})
