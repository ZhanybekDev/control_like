import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'
import { useInstagramModalStore } from '@/shared/store'
import { useHasPermission } from '@/entities/session'
import { InstagramCookiesForm } from './instagram-cookies-form'
import { InstagramCredentialsForm } from './instagram-credentials-form'
import { InstagramLoginPanel } from './instagram-login-panel'

export function InstagramConnectionDialog() {
  const { t } = useTranslation()
  const open = useInstagramModalStore((state) => state.open)
  const setOpen = useInstagramModalStore((state) => state.setOpen)
  const isAdmin = useHasPermission('monitoring.manage')

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('instagram.obnovlenieSessiiInstagram')}</DialogTitle>
          <DialogDescription>
            {isAdmin
              ? 'Автоматический вход по логину и паролю либо cookie из залогиненной сессии браузера.'
              : 'Сессия Instagram истекла — обновить её может администратор.'}
          </DialogDescription>
        </DialogHeader>

        {/* Mounted app-wide and opened from a session-expired handler any
            authenticated user can reach, so a non-admin has to see an
            explanation rather than the 403 these routes now return. */}
        {isAdmin ? (
          <Tabs defaultValue="auto">
            <TabsList>
              <TabsTrigger value="auto">{t('instagram.avtovhod')}</TabsTrigger>
              {/* The escape hatch: a checkpoint can only be cleared by hand. */}
              <TabsTrigger value="manual">{t('instagram.vruchnuyu')}</TabsTrigger>
            </TabsList>

            <TabsContent value="auto">
              <div className="space-y-6">
                <InstagramCredentialsForm enabled={open} />
                <div className="border-t border-border/70 pt-4">
                  <InstagramLoginPanel />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="manual">
              <InstagramCookiesForm
                open={open}
                onSuccess={() => setOpen(false)}
              />
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
