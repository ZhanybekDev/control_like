import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  useSubdivisionRegions, useCreateSubdivisionRegion, useUpdateSubdivisionRegion,
  useDeleteSubdivisionRegion, type SubdivisionRegion,
} from '@/entities/config-option'
import { useHasPermission } from '@/entities/session'
import { Button, Input, Label, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/shared/ui'

export function RegionsEditor() {
  const { t } = useTranslation()
  const canManage = useHasPermission('configuration.manage')
  const regions = useSubdivisionRegions()
  const create = useCreateSubdivisionRegion()
  const update = useUpdateSubdivisionRegion()
  const remove = useDeleteSubdivisionRegion()
  const [editing, setEditing] = useState<{ item?: SubdivisionRegion } | null>(null)
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<SubdivisionRegion | null>(null)
  const pending = create.isPending || update.isPending
  const error = create.error ?? update.error

  function open(item?: SubdivisionRegion) {
    create.reset()
    update.reset()
    setName(item?.name ?? '')
    setEditing({ item })
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || pending) return
    const options = { onSuccess: () => setEditing(null) }
    if (editing?.item) update.mutate({ id: editing.item.id, name: name.trim() }, options)
    else create.mutate(name.trim(), options)
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-label={t('subdivisions.regions')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{t('subdivisions.regions')}</h3>
        {canManage ? <Button variant="outline" size="sm" onClick={() => open()}><Plus />{t('subdivisions.addRegion')}</Button> : null}
      </div>
      {regions.isPending ? <p>{t('common.loading')}</p> : regions.error ? (
        <p role="alert" className="text-sm text-destructive">{regions.error.message}</p>
      ) : (regions.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('subdivisions.noRegions')}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {regions.data?.map((region) => (
            <li key={region.id} className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2">
              <span className="min-w-0 flex-1 break-words text-sm">{region.name}</span>
              {canManage ? <>
                <Button size="icon" variant="ghost" aria-label={t('subdivisions.editRegionNamed', { name: region.name })} onClick={() => open(region)}><Pencil className="size-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={t('subdivisions.deleteRegionNamed', { name: region.name })} onClick={() => { remove.reset(); setDeleting(region) }}><Trash2 className="size-4" /></Button>
              </> : null}
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <Dialog open onOpenChange={(value) => { if (!value && !pending) setEditing(null) }}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t(editing.item ? 'subdivisions.editRegion' : 'subdivisions.addRegion')}</DialogTitle>
              <DialogDescription>{t('subdivisions.regionHint')}</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="region-name">{t('subdivisions.name')}</Label>
                <Input id="region-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={255} disabled={pending} />
              </div>
              {error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={pending}>{t('common.cancel')}</Button>
                <Button type="submit" disabled={pending || !name.trim()}>{t(pending ? 'common.saving' : 'common.save')}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
      {deleting ? (
        <Dialog open onOpenChange={(value) => { if (!value && !remove.isPending) setDeleting(null) }}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t('subdivisions.deleteRegionNamed', { name: deleting.name })}</DialogTitle>
              <DialogDescription>{t('subdivisions.deleteRegionHint')}</DialogDescription>
            </DialogHeader>
            {remove.error ? <p role="alert" className="text-sm text-destructive">{remove.error.message}</p> : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={remove.isPending} onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
              <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}>{t('common.delete')}</Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  )
}
