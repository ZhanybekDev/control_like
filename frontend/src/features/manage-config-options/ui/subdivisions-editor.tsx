import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  useSubdivisionDetails,
  useCreateConfigOption,
  useUpdateConfigOption,
  useDeleteConfigOption,
  useSubdivisionRegions,
  filterSubdivisions,
  type ConfigOption,
  type SubdivisionRegion,
  TranslationFields,
  useNameLabels,
} from '@/entities/config-option'
import { useHasPermission } from '@/entities/session'
import {
  Button,
  Input,
  Label,
  SearchableSelect,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/shared/ui'

function SubdivisionForm({
  regions,
  item,
  onClose,
}: {
  regions: SubdivisionRegion[]
  item?: ConfigOption
  onClose: () => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const [name, setName] = useState(item?.value ?? '')
  const [parent, setParent] = useState(item?.regionId?.toString() ?? 'root')
  const [postalIndex, setPostalIndex] = useState(item?.postalIndex ?? '')
  const [email, setEmail] = useState(item?.email ?? '')
  const [address, setAddress] = useState(item?.address ?? '')
  const [labelRu, setLabelRu] = useState(item?.labelRu ?? '')
  const [labelKy, setLabelKy] = useState(item?.labelKy ?? '')
  const create = useCreateConfigOption()
  const update = useUpdateConfigOption()
  const pending = create.isPending || update.isPending
  const error = create.error ?? update.error
  const title = t(item ? 'subdivisions.edit' : 'subdivisions.addUnit')

  function submit(event: FormEvent) {
    event.preventDefault()
    const value = name.trim()
    const regionId = parent === 'root' ? null : Number(parent)
    if (!value || pending) return
    const details = {
      value,
      regionId,
      postalIndex: postalIndex.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      labelRu: labelRu.trim() || null,
      labelKy: labelKy.trim() || null,
    }
    if (item) update.mutate({ id: item.id, ...details }, { onSuccess: onClose })
    else create.mutate({ category: 'subdivision', ...details }, { onSuccess: onClose })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('subdivisions.formHint')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="subdivision-name">{t('subdivisions.district')}</Label>
            <Input
              id="subdivision-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={255}
              disabled={pending}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subdivision-parent">{t('subdivisions.region')}</Label>
            <SearchableSelect
              id="subdivision-parent"
              ariaLabel={t('subdivisions.region')}
              value={parent}
              onChange={setParent}
              disabled={pending || regions.length === 0}
              options={[
                { value: 'root', label: t('subdivisions.noParent') },
                ...regions
                  .map((row) => ({
                    value: String(row.id),
                    label: names.region(row.name),
                  })),
              ]}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subdivision-postal-index">{t('subdivisions.postalIndex')}</Label>
            <Input id="subdivision-postal-index" value={postalIndex} onChange={(event) => setPostalIndex(event.target.value)} maxLength={20} disabled={pending} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subdivision-email">{t('subdivisions.email')}</Label>
            <Input id="subdivision-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} disabled={pending} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="subdivision-address">{t('subdivisions.address')}</Label>
            <Input id="subdivision-address" value={address} onChange={(event) => setAddress(event.target.value)} maxLength={500} disabled={pending} />
          </div>
          <div className="sm:col-span-2">
            <TranslationFields
              labelRu={labelRu}
              labelKy={labelKy}
              onLabelRuChange={setLabelRu}
              onLabelKyChange={setLabelKy}
              disabled={pending}
            />
          </div>
          {item ? (
            <div className="space-y-1 rounded-lg bg-muted/50 p-3 sm:col-span-2">
              <p className="text-sm font-medium">{t('subdivisions.currentHead')}</p>
              <p className="text-sm text-muted-foreground">
                {item.currentHead?.fullName ?? t('subdivisions.noCurrentHead')}
                {item.currentHead?.position ? ` · ${names.position(item.currentHead.position)}` : ''}
              </p>
            </div>
          ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error.message}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {t(pending ? 'common.saving' : 'common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SubdivisionsEditor() {
  const { t } = useTranslation()
  const names = useNameLabels()
  const canManage = useHasPermission('configuration.manage')
  const { data: rows = [], isPending, error } = useSubdivisionDetails()
  const regions = useSubdivisionRegions()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<{ item?: ConfigOption } | null>(
    null,
  )
  const [deleting, setDeleting] = useState<ConfigOption | null>(null)
  const remove = useDeleteConfigOption()
  const visibleRows = filterSubdivisions(rows, query)

  return (
    <section className="space-y-4" aria-label={t('subdivisions.title')}>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1 sm:max-w-md"
          aria-label={t('subdivisions.search')}
          placeholder={t('subdivisions.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {canManage ? (
          <Button onClick={() => setEditing({})}>
            <Plus />
            {t('subdivisions.addUnit')}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{t('subdivisions.hint')}</p>
      {isPending ? (
        <p>{t('common.loading')}</p>
      ) : error ? (
        <p role="alert" className="text-destructive">
          {error.message}
        </p>
      ) : visibleRows.length === 0 ? (
        <p className="text-muted-foreground">{t('subdivisions.empty')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full table-fixed text-left text-sm">
            <thead className="border-b bg-muted/30 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{t('subdivisions.district')}</th>
                <th className="px-4 py-3 font-medium">{t('subdivisions.region')}</th>
                <th className="px-4 py-3 font-medium">{t('subdivisions.contacts')}</th>
                <th className="px-4 py-3 font-medium">{t('subdivisions.currentHead')}</th>
                {canManage ? <th className="w-24"><span className="sr-only">{t('subdivisions.edit')}</span></th> : null}
              </tr>
            </thead>
            <tbody className="divide-y">
              {visibleRows.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 [overflow-wrap:anywhere]">
                    <div className="font-medium">{row.value}</div>
                    {/* Перевод — второй строкой: исходное значение остаётся ключом. */}
                    {row.labelRu || row.labelKy ? (
                      <div className="text-xs text-muted-foreground">
                        {[row.labelRu, row.labelKy].filter(Boolean).join(' · ')}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]">
                    {row.region ? names.region(row.region.name) : t('subdivisions.noParent')}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]">
                    <div>{row.postalIndex || '—'}</div>
                    <div>{row.email || '—'}</div>
                    <div>{row.address || '—'}</div>
                  </td>
                  <td className="px-4 py-3 [overflow-wrap:anywhere]">
                    <div className="font-medium">{row.currentHead?.fullName ?? t('subdivisions.noCurrentHead')}</div>
                    {row.currentHead?.position ? <div className="text-muted-foreground">{names.position(row.currentHead.position)}</div> : null}
                  </td>
                  {canManage ? (
                    <td className="px-2 py-2">
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label={t('subdivisions.editNamed', { name: row.value })} onClick={() => setEditing({ item: row })}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label={t('subdivisions.deleteNamed', { name: row.value })} onClick={() => { remove.reset(); setDeleting(row) }}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing ? (
        <SubdivisionForm regions={regions.data ?? []} {...editing} onClose={() => setEditing(null)} />
      ) : null}
      {deleting ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !remove.isPending) setDeleting(null)
          }}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t('subdivisions.deleteNamed', { name: deleting.value })}</DialogTitle>
              <DialogDescription>{t('subdivisions.deleteHint')}</DialogDescription>
            </DialogHeader>
            {remove.error ? (
              <p role="alert" className="text-destructive">
                {remove.error.message}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={remove.isPending}
                onClick={() => setDeleting(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
              >
                {t('common.delete')}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  )
}
