import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'
import { useViewPassword } from '../model/use-view-password'

export function ViewAccountPassword({
  kind,
  id,
}: {
  kind: 'account' | 'submission'
  id: number
}) {
  const { t } = useTranslation()
  const password = useViewPassword(kind, id)
  return (
    <div className="space-y-1 text-sm">
      {password.data ? (
        <>
          <p>
            {password.data.password === null ? (
              t('accountPassword.unavailable')
            ) : (
              <span className="whitespace-pre-wrap break-all font-mono">
                {password.data.password}
              </span>
            )}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => password.reset()}>
            {t('ui.password.hide')}
          </Button>
        </>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={password.isPending}
          onClick={() => password.mutate()}
        >
          {password.isPending ? t('common.loadingShort') : t('ui.password.show')}
        </Button>
      )}
      {password.isError ? <p role="alert" className="text-destructive">{password.error.message}</p> : null}
    </div>
  )
}
