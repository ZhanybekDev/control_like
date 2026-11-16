import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Label, Switch } from '@/shared/ui'
import { useUpdateMyAccount, type Account } from '@/entities/account'

/**
 * Видимость своего Instagram — переключателем прямо в карточке профиля.
 *
 * Не в форме правки под кнопкой «Редактировать»: это не поле анкеты, а
 * решение о приватности, и человек должен видеть его текущее состояние, не
 * открывая ничего. Поэтому и сохраняется сразу, без «Сохранить».
 */
export function InstagramVisibilitySwitch({ account }: { account: Account }) {
  const { t } = useTranslation()
  const update = useUpdateMyAccount()

  // `showsInstagram` может не прийти только с ответов create/update — в карточке
  // профиля оно есть всегда (в базе колонка NOT NULL DEFAULT true).
  const saved = account.showsInstagram !== false
  // Пока запрос в пути, показываем то, что человек только что выбрал: иначе
  // переключатель отскакивает назад до ответа сервера и выглядит сломанным. При
  // отказе он вернётся к сохранённому значению — рядом с текстом ошибки.
  const checked = update.isPending
    ? (update.variables.showsInstagram ?? saved)
    : saved

  return (
    <div className="space-y-2 px-6 py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="my-instagram-visible">{t('profile.pokazyvatMoyInstagram')}</Label>
          <p className="text-xs text-muted-foreground">
            {t('profile.vyklyuchiteIKollegiUvidyat')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {update.isPending ? (
            <Loader2
              className="size-4 animate-spin text-muted-foreground"
              aria-hidden
            />
          ) : null}
          <Switch
            id="my-instagram-visible"
            checked={checked}
            disabled={update.isPending}
            onCheckedChange={(next) => update.mutate({ showsInstagram: next })}
          />
        </div>
      </div>
      {/* Переключатель уже щёлкнул, а сервер отказал — сказать об этом прямо:
          иначе человек уходит уверенным, что логин скрыт, а он виден. */}
      {update.isError ? (
        <p className="text-sm text-destructive">
          {t('profile.saveFailed', { message: update.error.message })}
        </p>
      ) : null}
    </div>
  )
}
