import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { Button, ConfirmDialog, Input, SearchableSelect } from '@/shared/ui'
import {
  cabinetLabel,
  cabinetIdOf,
  cabinetValueOf,
  type Cabinet,
  useCabinets,
  useCreateCabinet,
  useDeleteCabinet,
  useUpdateCabinet,
} from '@/entities/cabinet'

import { CabinetAudit } from './cabinet-audit'

const MAX_NUMBER = 20
const MAX_NAME = 120

/**
 * Справочник кабинетов: номер и название. Переписка идёт между кабинетами,
 * поэтому удалить можно только пустой кабинет без переписки — причину отказа
 * называет сервер, она показывается в окне подтверждения.
 */
export function CabinetsEditor() {
  const { t } = useTranslation()
  const { data, isLoading, isError } = useCabinets()
  const create = useCreateCabinet()
  const update = useUpdateCabinet()
  const remove = useDeleteCabinet()

  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState<number | null>(null)
  const [editing, setEditing] = useState<{
    id: number
    number: string
    name: string
    parentId: number | null
  } | null>(null)
  const [deleting, setDeleting] = useState<Cabinet | null>(null)

  function onAdd(event: FormEvent) {
    event.preventDefault()
    if (!number.trim() || !name.trim()) return
    create.mutate(
      { number: number.trim(), name: name.trim(), parentId },
      {
        onSuccess: () => {
          setNumber('')
          setName('')
          setParentId(null)
        },
      },
    )
  }

  function onSave(event: FormEvent) {
    event.preventDefault()
    if (!editing || !editing.number.trim() || !editing.name.trim()) return
    update.mutate(
      {
        id: editing.id,
        payload: {
          number: editing.number.trim(),
          name: editing.name.trim(),
          parentId: editing.parentId,
        },
      },
      { onSuccess: () => setEditing(null) },
    )
  }

  function parentSelect(
    value: number | null,
    onChange: (id: number | null) => void,
    excluded?: number,
  ) {
    return (
      <SearchableSelect
        value={cabinetValueOf(value)}
        onChange={(v) => onChange(cabinetIdOf(v))}
        ariaLabel={t('cabinets.parent')}
        searchPlaceholder={t('cabinets.search')}
        emptyMessage={t('cabinets.nothingFound')}
        options={[
          { value: 'none', label: t('cabinets.parentNone') },
          ...(data ?? [])
            .filter((c) => c.id !== excluded)
            .map((c) => ({ value: String(c.id), label: cabinetLabel(t, c) })),
        ]}
      />
    )
  }

  const listError = create.error ?? update.error

  return (
    <div className="space-y-3">
      {isLoading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <p className="text-sm text-destructive">{t('cabinets.loadFailed')}</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {(data ?? []).map((cabinet) =>
            editing?.id === cabinet.id ? (
              <li key={cabinet.id}>
                <form onSubmit={onSave} className="flex flex-wrap items-center gap-2 py-1.5">
                  <Input
                    className="w-24 shrink-0"
                    value={editing.number}
                    maxLength={MAX_NUMBER}
                    aria-label={t('cabinets.number')}
                    onChange={(event) => setEditing({ ...editing, number: event.target.value })}
                    autoFocus
                  />
                  <Input
                    value={editing.name}
                    maxLength={MAX_NAME}
                    aria-label={t('cabinets.name')}
                    onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                  />
                  {parentSelect(
                    editing.parentId,
                    (parentId) => setEditing({ ...editing, parentId }),
                    editing.id,
                  )}
                  <Button type="submit" size="sm" disabled={update.isPending}>
                    {t('common.save')}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setEditing(null)}
                    aria-label={t('common.cancel')}
                  >
                    <X className="size-4" />
                  </Button>
                </form>
              </li>
            ) : (
              <li
                key={cabinet.id}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-muted/40"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{cabinetLabel(t, cabinet)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t('cabinets.members', { count: cabinet.memberCount })}
                    {cabinet.parentId != null && (
                      <span className="block">
                        {t('cabinets.parent')}:{' '}
                        {cabinetLabel(
                          t,
                          data?.find((c) => c.id === cabinet.parentId) ?? {
                            number: String(cabinet.parentId),
                            name: '',
                          },
                        )}
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      setEditing({
                        id: cabinet.id,
                        number: cabinet.number,
                        name: cabinet.name,
                        parentId: cabinet.parentId ?? null,
                      })
                    }
                    aria-label={t('cabinets.edit', { number: cabinet.number })}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      remove.reset()
                      setDeleting(cabinet)
                    }}
                    aria-label={t('cabinets.delete', { number: cabinet.number })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </span>
              </li>
            ),
          )}
          {data?.length === 0 ? (
            <li className="py-2 text-sm text-muted-foreground">{t('cabinets.empty')}</li>
          ) : null}
        </ul>
      )}

      <form
        onSubmit={onAdd}
        className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3"
      >
        <Input
          className="w-24 shrink-0"
          value={number}
          maxLength={MAX_NUMBER}
          placeholder={t('cabinets.number')}
          aria-label={t('cabinets.number')}
          onChange={(event) => setNumber(event.target.value)}
        />
        <Input
          value={name}
          maxLength={MAX_NAME}
          placeholder={t('cabinets.namePlaceholder')}
          aria-label={t('cabinets.name')}
          onChange={(event) => setName(event.target.value)}
        />
        {parentSelect(parentId, setParentId)}
        <Button type="submit" disabled={create.isPending || !number.trim() || !name.trim()}>
          <Plus />
          {t('common.add')}
        </Button>
      </form>

      {listError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {listError.message}
        </p>
      ) : null}

      <CabinetAudit />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={t('cabinets.deleteTitle', { number: deleting?.number ?? '' })}
        description={t('cabinets.deleteHint')}
        actionLabel={t('common.delete')}
        pending={remove.isPending}
        error={remove.error?.message ?? null}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })
        }}
      />
    </div>
  )
}
