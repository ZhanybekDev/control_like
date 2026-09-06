import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Loader2, Plus, TriangleAlert } from 'lucide-react'
import { Button, PageContainer } from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import { useRoles } from '@/entities/role'
import {
  useCreateMailing,
  useMailingList,
  useUpdateMailing,
  type MailingRow as Row,
  type SaveMailingPayload,
} from '@/entities/mailing'
import { MailingForm } from '@/features/compose-mailing'
import { MailingRow } from './mailing-row'

/**
 * Кому уходит рассылка.
 *
 * У встроенной получателей решают галочки ролей, у своей — то, что выбрал автор.
 * Названия ролей берутся из справочника: администратор выбирал «Кадровик», а не
 * `hr`, и код в списке читался бы как чужой технический мусор.
 */
function describeAudience(
  row: Row,
  roleNames: Map<string, string>,
  t: TFunction,
): string {
  if (row.kind === 'builtin') return t('mailings.rolesWithFlag')
  const mailing = row.custom
  if (!mailing || mailing.audienceKind === 'all') return t('mailings.everyone')
  return [
    ...mailing.roleCodes.map((code) => roleNames.get(code) ?? code),
    ...mailing.subdivisions,
  ].join(', ')
}

/**
 * Рассылки — один список.
 *
 * Деления на «свои» и «системные» нет намеренно: для администратора это одна
 * сущность — письмо, у которого есть текст, получатели и время. Разное у них
 * только то, что в этом письме можно менять.
 */
export function MailingsPage() {
  const { t } = useTranslation()
  const list = useMailingList()
  const roles = useRoles()
  const canManage = useHasPermission('mailings.manage')
  const create = useCreateMailing()
  const update = useUpdateMailing()

  // null — форма закрыта; 'new' — пишем новую; строка — правим её рассылку.
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const saveError = create.error?.message ?? update.error?.message ?? null

  function save(payload: SaveMailingPayload): void {
    if (editing === 'new') {
      create.mutate(payload, { onSuccess: () => setEditing(null) })
      return
    }
    const mailing = editing === null ? null : editing.custom
    if (mailing) {
      update.mutate(
        { id: mailing.id, payload },
        { onSuccess: () => setEditing(null) },
      )
    }
  }

  if (list.isLoading) {
    return (
      <PageContainer title={t('nav.mailings')}>
        <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('mailings.loading')}
        </div>
      </PageContainer>
    )
  }

  if (list.isError) {
    return (
      <PageContainer title={t('nav.mailings')}>
        <div className="flex items-center gap-2 py-16 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {list.error.message}
        </div>
      </PageContainer>
    )
  }

  const rows = list.data ?? []
  const roleNames = new Map(
    (roles.data ?? []).map((role) => [role.code, role.name]),
  )

  return (
    <PageContainer
      title={t('nav.mailings')}
      description={t('mailings.subtitle')}
    >
      <div className="space-y-6">
        {editing !== null ? (
          <section className="rounded-lg border border-border p-4">
            <h3 className="mb-4 text-sm font-medium">
              {editing === 'new' ? t('mailings.new') : t('mailings.edit')}
            </h3>
            <MailingForm
              mailing={editing === 'new' ? null : editing.custom}
              saving={create.isPending || update.isPending}
              error={saveError}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
          </section>
        ) : canManage ? (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            {t('mailings.new')}
          </Button>
        ) : null}

        <ul className="space-y-3">
          {rows.map((row) => (
            <MailingRow
              key={row.id}
              row={row}
              audience={describeAudience(row, roleNames, t)}
              onEdit={() => setEditing(row)}
            />
          ))}
        </ul>
      </div>
    </PageContainer>
  )
}
