import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, CircleAlert } from 'lucide-react'
import { useSaveZoomCredentials, useZoomStatus } from '@/entities/zoom'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  useToast,
} from '@/shared/ui'

/**
 * Ключи служебного приложения Zoom (Server-to-Server OAuth). Сервер проверяет
 * их у Zoom перед сохранением; секрет обратно не отдаётся, поэтому поля
 * каждый раз пустые — вставляются все три заново.
 */
export function ZoomSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { data: status } = useZoomStatus(open)
  const save = useSaveZoomCredentials()
  const [accountId, setAccountId] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')

  const valid =
    accountId.trim().length >= 5 &&
    clientId.trim().length >= 5 &&
    clientSecret.trim().length >= 10

  const reset = (): void => {
    setAccountId('')
    setClientId('')
    setClientSecret('')
    save.reset()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('notices.zoom.title')}</DialogTitle>
          <DialogDescription>{t('notices.zoom.description')}</DialogDescription>
        </DialogHeader>
        {status ? (
          <p
            className={
              status.configured
                ? 'flex items-center gap-2 text-sm text-emerald-600'
                : 'flex items-center gap-2 text-sm text-muted-foreground'
            }
          >
            {status.configured ? (
              <CheckCircle2 className="size-4" />
            ) : (
              <CircleAlert className="size-4" />
            )}
            <span>
              {status.configured
                ? t('notices.zoom.connected')
                : t('notices.zoom.notConnected')}
            </span>
            {status.configured && status.accountId ? (
              <span className="text-muted-foreground">
                Account ID {status.accountId}
              </span>
            ) : null}
          </p>
        ) : null}
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!valid) return
            save.mutate(
              {
                accountId: accountId.trim(),
                clientId: clientId.trim(),
                clientSecret: clientSecret.trim(),
              },
              {
                onSuccess: () => {
                  toast({ title: t('notices.zoom.saved') })
                  setClientSecret('')
                },
              },
            )
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="zoom-account">Account ID</Label>
            <Input
              id="zoom-account"
              value={accountId}
              autoComplete="off"
              onChange={(event) => setAccountId(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="zoom-client">Client ID</Label>
            <Input
              id="zoom-client"
              value={clientId}
              autoComplete="off"
              onChange={(event) => setClientId(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="zoom-secret">Client Secret</Label>
            <Input
              id="zoom-secret"
              type="password"
              value={clientSecret}
              autoComplete="new-password"
              onChange={(event) => setClientSecret(event.target.value)}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t('notices.zoom.hint')}</p>
          {save.error ? (
            <p role="alert" className="text-sm text-destructive">
              {save.error.message}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.close')}
            </Button>
            <Button type="submit" disabled={!valid || save.isPending}>
              {save.isPending ? t('common.saving') : t('notices.zoom.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
