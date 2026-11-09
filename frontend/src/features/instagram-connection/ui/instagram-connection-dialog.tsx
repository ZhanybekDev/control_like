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
import { useInstagramModalStore, type InstagramModalTab } from '@/shared/store'
import { useHasPermission } from '@/entities/session'
import { InstagramCookiesForm } from './instagram-cookies-form'
import { InstagramCredentialsForm } from './instagram-credentials-form'
import { InstagramGraphForm } from './instagram-graph-form'
import { InstagramLoginPanel } from './instagram-login-panel'

export function InstagramConnectionDialog() {
  const { t } = useTranslation()
  const open = useInstagramModalStore((state) => state.open)
  const setOpen = useInstagramModalStore((state) => state.setOpen)
  const tab = useInstagramModalStore((state) => state.tab)
  const setTab = useInstagramModalStore((state) => state.setTab)
  const isAdmin = useHasPermission('monitoring.manage')

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('instagram.obnovlenieSessiiInstagram')}</DialogTitle>
          <DialogDescription>
            {isAdmin
              ? t('instagram.dialogDescription')
              : 'Сессия Instagram истекла — обновить её может администратор.'}
          </DialogDescription>
        </DialogHeader>

        {/* Mounted app-wide and opened from a session-expired handler any
            authenticated user can reach, so a non-admin has to see an
            explanation rather than the 403 these routes now return. */}
        {isAdmin ? (
          // Вкладка — в общем сторе: кнопка «Подключить токен» открывает
          // диалог сразу на «Официальном API». Radix отдаёт строку, а значения
          // — ровно три TabsTrigger ниже.
          <Tabs
            value={tab}
            onValueChange={(value) => setTab(value as InstagramModalTab)}
          >
            <TabsList>
              <TabsTrigger value="auto">{t('instagram.avtovhod')}</TabsTrigger>
              {/* The escape hatch: a checkpoint can only be cleared by hand. */}
              <TabsTrigger value="manual">{t('instagram.vruchnuyu')}</TabsTrigger>
              <TabsTrigger value="graph">{t('instagram.tabGraph')}</TabsTrigger>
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

            <TabsContent value="graph">
              <InstagramGraphForm enabled={open} />
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
