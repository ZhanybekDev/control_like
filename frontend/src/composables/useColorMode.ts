import { onMounted, ref } from 'vue'

type Mode = 'light' | 'dark'

const STORAGE_KEY = 'control-like-theme'
const mode = ref<Mode>('light')

function apply(value: Mode) {
  document.documentElement.classList.toggle('dark', value === 'dark')
}

export function useColorMode() {
  onMounted(() => {
    const stored = localStorage.getItem(STORAGE_KEY) as Mode | null
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    mode.value = stored ?? (prefersDark ? 'dark' : 'light')
    apply(mode.value)
  })

  function toggle() {
    mode.value = mode.value === 'dark' ? 'light' : 'dark'
    localStorage.setItem(STORAGE_KEY, mode.value)
    apply(mode.value)
  }

  return { mode, toggle }
}
