import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { Button, ConfirmDialog, Input } from '@/shared/ui'
import {
  useCabinets,
  useCreateCabinet,
  useDeleteCabinet,
  useUpdateCabinet,
  type Cabinet,
} from '@/entities/cabinet'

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
  const [editing, setEditing] = useState<{ id: number; number: string; name: string } | null>(null)
  const [deleting, setDeleting] = useState<Cabinet | null>(null)

  function onAdd(event: FormEvent) {
    event.preventDefault()
    if (!number.trim() || !name.trim()) return
    create.mutate(
      { number: number.trim(), name: name.trim() },
      {
        onSuccess: () => {
          setNumber('')
          setName('')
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
        payload: { number: editing.number.trim(), name: editing.name.trim() },
      },
      { onSuccess: () => setEditing(null) },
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
                <form onSubmit={onSave} className="flex items-center gap-2 py-1.5">
                  <Input
                    className="w-20"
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
                  <span className="block text-sm font-medium">
                    {t('cabinets.label', { number: cabinet.number, name: cabinet.name })}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t('cabinets.members', { count: cabinet.memberCount })}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      setEditing({ id: cabinet.id, number: cabinet.number, name: cabinet.name })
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

      <form onSubmit={onAdd} className="flex items-center gap-2 border-t border-border/60 pt-3">
        <Input
          className="w-20"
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
