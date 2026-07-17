import { create } from 'zustand'

// App-wide flag for the Instagram cookie-update modal. Lives in shared so that
// both the header indicator and the like-check flow (two separate features) can
// open it without importing each other.
interface InstagramModalState {
  open: boolean
  setOpen: (open: boolean) => void
}

export const useInstagramModalStore = create<InstagramModalState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))
