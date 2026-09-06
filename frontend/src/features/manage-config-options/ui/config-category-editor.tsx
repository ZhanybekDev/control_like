import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { Button, Input } from '@/shared/ui'
import {
  useConfigOptions,
  useCreateConfigOption,
  useDeleteConfigOption,
  useUpdateConfigOption,
  type ConfigCategory,
} from '@/entities/config-option'

// Values may be a plain name or "Название — адрес". Splitting on the em dash
// lets the list show the name prominently and the address as a muted second
// line, instead of one hard-to-scan run of text.
function OptionValue({ value }: { value: string }) {
  const sep = value.indexOf(' — ')
  if (sep === -1) {
    return <span className="text-sm font-medium">{value}</span>
  }
  return (
    <span className="min-w-0 flex-1 space-y-0.5">
      <span className="block text-sm font-medium">{value.slice(0, sep)}</span>
      <span className="block text-xs leading-snug text-muted-foreground">
        {value.slice(sep + 3)}
      </span>
    </span>
  )
}

// Manages the editable option list for one category: list existing values, edit
// a value in place, delete one, and add a new one. Deleting/editing is a picklist
// change only — accounts that already stored a value keep it.
export function ConfigCategoryEditor({
  category,
  title,
  addPlaceholder,
}: {
  category: ConfigCategory
  title: string
  addPlaceholder: string
}) {
  const { t } = useTranslation()
  const { data, isLoading, isError } = useConfigOptions()
  const create = useCreateConfigOption()
  const update = useUpdateConfigOption()
  const remove = useDeleteConfigOption()

  const options = (data ?? []).filter((option) => option.category === category)

  const [newValue, setNewValue] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editValue, setEditValue] = useState('')

  function onAdd(event: FormEvent) {
    event.preventDefault()
    const value = newValue.trim()
    if (!value) return
    create.mutate({ category, value }, { onSuccess: () => setNewValue('') })
  }

  function startEdit(id: number, value: string) {
    setEditingId(id)
    setEditValue(value)
  }

  function onSaveEdit() {
    const value = editValue.trim()
    if (!value || editingId === null) return
    update.mutate(
      { id: editingId, value },
      { onSuccess: () => setEditingId(null) },
    )
  }

  function onDelete(id: number, value: string) {
    if (window.confirm(`Удалить «${value}» из списка?`)) remove.mutate(id)
  }

  const mutationError = create.error ?? update.error ?? remove.error

  return (
    <div className="space-y-3">
        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <p className="text-sm text-destructive">
            {t('configuration.neUdalosZagruzitSpisok')}
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {options.map((option) =>
              editingId === option.id ? (
                <li key={option.id} className="flex items-center gap-2">
                  <Input
                    value={editValue}
                    onChange={(event) => setEditValue(event.target.value)}
                    aria-label={`Изменить «${option.value}»`}
                    autoFocus
                  />
                  <Button
                    size="sm"
                    onClick={onSaveEdit}
                    disabled={update.isPending || !editValue.trim()}
                  >
                    {t('common.save')}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setEditingId(null)}
                    aria-label="Отмена"
                  >
                    <X className="size-4" />
                  </Button>
                </li>
              ) : (
                <li
                  key={option.id}
                  className="flex items-start justify-between gap-2 rounded-lg px-2 py-2 hover:bg-muted/40"
                >
                  <OptionValue value={option.value} />
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => startEdit(option.id, option.value)}
                      aria-label={`Изменить «${option.value}»`}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => onDelete(option.id, option.value)}
                      disabled={remove.isPending}
                      aria-label={`Удалить «${option.value}»`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              ),
            )}
            {options.length === 0 ? (
              <li className="py-2 text-sm text-muted-foreground">
                {t('configuration.pokaNetVariantov')}
              </li>
            ) : null}
          </ul>
        )}

        <form onSubmit={onAdd} className="flex gap-2">
          <Input
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            placeholder={addPlaceholder}
            aria-label={`Добавить в «${title}»`}
          />
          <Button
            type="submit"
            disabled={create.isPending || !newValue.trim()}
            className="shrink-0"
          >
            <Plus className="size-4" />
            {t('common.add')}
          </Button>
        </form>

        {mutationError ? (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {mutationError.message}
          </div>
        ) : null}
    </div>
  )
}
