import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'
import { useInstagramModalStore } from '@/shared/store'
import { InstagramCookiesForm } from './instagram-cookies-form'

export function InstagramConnectionDialog() {
  const open = useInstagramModalStore((state) => state.open)
  const setOpen = useInstagramModalStore((state) => state.setOpen)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Обновление сессии Instagram</DialogTitle>
          <DialogDescription>
            Вставь актуальные cookie из залогиненной сессии браузера.
          </DialogDescription>
        </DialogHeader>
        <InstagramCookiesForm open={open} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
