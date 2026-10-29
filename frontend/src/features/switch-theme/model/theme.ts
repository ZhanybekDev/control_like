export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'control-like:theme'

export function getTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme

  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Тема всё равно применяется, даже если хранилище браузера недоступно.
  }
}
