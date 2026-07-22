import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'
import { useInstagramModalStore } from '@/shared/store'
import { useIsAdmin } from '@/entities/session'
import { InstagramCookiesForm } from './instagram-cookies-form'
import { InstagramCredentialsForm } from './instagram-credentials-form'

export function InstagramConnectionDialog() {
  const open = useInstagramModalStore((state) => state.open)
  const setOpen = useInstagramModalStore((state) => state.setOpen)
  const isAdmin = useIsAdmin()

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Обновление сессии Instagram</DialogTitle>
          <DialogDescription>
            {isAdmin
              ? 'Логин и пароль для автоматического входа либо cookie из залогиненной сессии браузера.'
              : 'Сессия Instagram истекла — обновить её может администратор.'}
          </DialogDescription>
        </DialogHeader>

        {/* Mounted app-wide and opened from a session-expired handler any
            authenticated user can reach, so a non-admin has to see an
            explanation rather than the 403 these routes now return. */}
        {isAdmin ? (
          <div className="space-y-6">
            <InstagramCredentialsForm enabled={open} />
            <div className="border-t border-border/70 pt-4">
              <InstagramCookiesForm
                open={open}
                onSuccess={() => setOpen(false)}
              />
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
