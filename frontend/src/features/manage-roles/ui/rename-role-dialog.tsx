import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
} from '@/shared/ui'
import { useRenameRole, type Role } from '@/entities/role'

/**
 * Переименование роли: меняется только человеческое название.
 *
 * Код роли (`admin`, `direktor`) остаётся прежним и показан рядом отключённым
 * полем — на него ссылается `user.role` у каждого логина, и смена кода была бы
 * миграцией данных, а не правкой подписи. Показать его всё же стоит: иначе
 * непонятно, почему переименованная роль по-прежнему зовётся `direktor` в
 * остальных местах.
 */
export function RenameRoleDialog({
  role,
  trigger,
}: {
  role: Role
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const rename = useRenameRole()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(role.name)

  // Поле наполняется в момент открытия, а не эффектом на каждое изменение
  // роли: роль могли переименовать в другой вкладке, и синхронизация «на
  // каждый рендер» стёрла бы набранное на полуслове.
  function openDialog(): void {
    setName(role.name)
    rename.reset()
    setOpen(true)
  }

  function close(): void {
    setName(role.name)
    rename.reset()
    setOpen(false)
  }

  const trimmed = name.trim()
  const unchanged = trimmed === role.name

  function onSubmit(event: FormEvent): void {
    event.preventDefault()
    if (!trimmed || unchanged) return
    rename.mutate({ id: role.id, name: trimmed }, { onSuccess: close })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? openDialog() : close())}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('roles.pereimenovatRol')}</DialogTitle>
          <DialogDescription>
            {t('roles.menyaetsyaTolkoNazvaniePrava')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`rename-role-${role.id}`}>{t('mailings.name')}</Label>
            <Input
              id={`rename-role-${role.id}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`rename-role-code-${role.id}`}>{t('roles.create.code')}</Label>
            <Input
              id={`rename-role-code-${role.id}`}
              value={role.code}
              className="font-mono"
              disabled
              readOnly
            />
            <p className="text-xs text-muted-foreground">
              {t('roles.kodNeMenyaetsyaNa')}
            </p>
          </div>

          {rename.isError ? (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {rename.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={close}
              disabled={rename.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!trimmed || unchanged || rename.isPending}
            >
              {rename.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              {t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
