import { defineStore } from 'pinia'
import { ref } from 'vue'
import { apiGet, ApiError } from '@/api/http'

interface HealthResponse {
  status: string
  service: string
}

export const useHealthStore = defineStore('health', () => {
  const status = ref<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const service = ref<string | null>(null)
  const error = ref<string | null>(null)

  async function check() {
    status.value = 'loading'
    error.value = null
    try {
      const data = await apiGet<HealthResponse>('/health')
      service.value = data.service
      status.value = 'ok'
    } catch (e) {
      status.value = 'error'
      error.value = e instanceof ApiError ? e.message : 'Unknown error'
    }
  }

  return { status, service, error, check }
})
