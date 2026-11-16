import { Pencil, Trash2, TriangleAlert, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge, Button } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { useDeleteRole, type Role } from '@/entities/role'
import { RenameRoleDialog } from './rename-role-dialog'

export function RolesList({
  roles,
  selectedId,
  onSelect,
}: {
  roles: Role[]
  selectedId: number | null
  onSelect: (id: number) => void
}) {
  const { t } = useTranslation()
  const remove = useDeleteRole()

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {roles.map((role) => (
          <li key={role.id}>
            <div
              className={cn(
                'flex items-center gap-3 rounded-lg border p-3 transition-colors',
                role.id === selectedId
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:bg-muted/50',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(role.id)}
                className="min-w-0 flex-1 cursor-pointer text-left"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{role.name}</span>
                  {role.isSystem ? (
                    <Badge variant="secondary">{t('roles.badgeSystem')}</Badge>
                  ) : null}
                  {role.isDefault ? (
                    <Badge variant="outline">{t('roles.badgeDefault')}</Badge>
                  ) : null}
                  {/* Видно сразу в списке: иначе, чтобы узнать, ждут ли от
                      роли КПД, пришлось бы открывать каждую по очереди. */}
                  {!role.writesKpd ? (
                    <Badge variant="outline">{t('roles.badgeNoKpd')}</Badge>
                  ) : null}
                </span>
                <span className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="font-mono">{role.code}</span>
                  <span className="flex items-center gap-1">
                    <Users className="size-3" />
                    {role.memberCount}
                  </span>
                </span>
              </button>
              {/* Название правится у любой роли, включая системную: код при
                  этом не меняется, а подпись в интерфейсе — дело вкуса. */}
              <RenameRoleDialog
                role={role}
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('roles.renameAria', { name: role.name })}
                  >
                    <Pencil className="size-4" />
                  </Button>
                }
              />
              {/* Системную роль и роль с людьми сервер удалить не даст —
                  не показываем кнопку, чтобы не звать на заведомый отказ. */}
              {!role.isSystem && role.memberCount === 0 ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('roles.deleteAria', { name: role.name })}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        t('roles.confirmDelete', { name: role.name }),
                      )
                    ) {
                      remove.mutate(role.id)
                    }
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {remove.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {remove.error.message}
        </p>
      ) : null}

    </div>
  )
}
