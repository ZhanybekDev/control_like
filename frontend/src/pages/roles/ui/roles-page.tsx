import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, TriangleAlert } from 'lucide-react'
import { PageContainer } from '@/shared/ui'
import { useRoles } from '@/entities/role'
import { useHasPermission } from '@/entities/session'
import {
  CreateRoleDialog,
  PermissionMatrix,
  RolesList,
} from '@/features/manage-roles'

// Управление ролями: слева список, справа матрица прав выбранной роли.
// Право `roles.view` открывает страницу на чтение, `roles.manage` — правку;
// решение всё равно принимает сервер, здесь мы только не показываем органы
// управления тому, кто ими всё равно не воспользуется.
export function RolesPage() {
  const { t } = useTranslation()
  const { data: roles, isLoading, isError, error } = useRoles()
  const canManage = useHasPermission('roles.manage')
  // null означает «человек ещё ничего не выбирал» — тогда показываем первую
  // роль. Это выводится из состояния, а не проставляется эффектом: эффект дал
  // бы лишний проход рендера с пустой правой колонкой, которая читается как
  // поломка.
  const [selectedId, setSelectedId] = useState<number | null>(null)

  if (isLoading) {
    return (
      <PageContainer title={t('nav.roles')}>
        <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('roles.zagruzhaemRoli')}
        </div>
      </PageContainer>
    )
  }

  if (isError) {
    return (
      <PageContainer title={t('nav.roles')}>
        <div className="flex items-center gap-2 py-16 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {error.message}
        </div>
      </PageContainer>
    )
  }

  const list = roles ?? []
  const selected =
    list.find((role) => role.id === selectedId) ?? list[0] ?? null

  return (
    <PageContainer
      title={t('nav.roles')}
      description={t('roles.subtitle')}
      actions={
        canManage ? <CreateRoleDialog onCreated={setSelectedId} /> : undefined
      }
    >
      {list.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">
          {t('roles.roleyPokaNet')}
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
          <section aria-label={t('roles.list')}>
            {canManage ? (
              <RolesList
                roles={list}
                selectedId={selected?.id ?? null}
                onSelect={setSelectedId}
              />
            ) : (
              <ul className="space-y-2">
                {list.map((role) => (
                  <li key={role.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(role.id)}
                      className="w-full cursor-pointer rounded-lg border border-border p-3 text-left text-sm hover:bg-muted/50"
                    >
                      {role.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label={t('roles.permissions')} className="min-w-0">
            {selected ? (
              <>
                <h2 className="mb-4 text-lg font-medium">
                  {t('roles.permissionsOf', { name: selected.name })}
                </h2>
                {canManage ? (
                  <PermissionMatrix role={selected} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t('roles.dlyaIzmeneniyaPravNuzhno')}
                  </p>
                )}
              </>
            ) : null}
          </section>
        </div>
      )}
    </PageContainer>
  )
}
