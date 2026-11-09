import { create } from 'zustand'

// Вкладки диалога подключения Instagram: автовход, ручные cookie и токен
// официального API.
export type InstagramModalTab = 'auto' | 'manual' | 'graph'

// App-wide flag for the Instagram connection modal. Lives in shared so that
// both the header indicator and the subscription check (two separate features)
// can open it without importing each other.
interface InstagramModalState {
  open: boolean
  tab: InstagramModalTab
  // Вкладку выбирает только открытие. Открытие без вкладки — это обработчики
  // протухших cookie, им нужен «Автовход», а не вкладка, открытая в прошлый
  // раз. Закрытие вкладку не трогает: за время анимации закрытия содержимое
  // иначе подменилось бы формами автовхода.
  setOpen: (open: boolean, tab?: InstagramModalTab) => void
  setTab: (tab: InstagramModalTab) => void
}

export const useInstagramModalStore = create<InstagramModalState>((set) => ({
  open: false,
  tab: 'auto',
  setOpen: (open, tab = 'auto') => set(open ? { open, tab } : { open }),
  setTab: (tab) => set({ tab }),
}))
