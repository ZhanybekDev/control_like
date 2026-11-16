import { useMemo, useState } from 'react'
import { Building2, MapPin, ChevronDown, ChevronRight, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { filterSubdivisions, useNameLabels, useSubdivisionHierarchy, useSubdivisionRegions } from '@/entities/config-option'
import { useHasPermission } from '@/entities/session'
import { Button, Input } from '@/shared/ui'
import { OrgTree, type OrgTreeNode } from '@/widgets/org-tree'

interface SubdivisionGraphItem { name: string; kind: 'region' | 'pssi' }

export function SubdivisionsGraph() {
  const { t } = useTranslation()
  const names = useNameLabels()
  const canManage = useHasPermission('configuration.manage')
  const { data: rows = [], isPending, error } = useSubdivisionHierarchy()
  const regions = useSubdivisionRegions()
  const [query, setQuery] = useState('')
  const nodes = useMemo<OrgTreeNode<SubdivisionGraphItem>[]>(() => {
    const visible = filterSubdivisions(rows, query)
    const usedRegions = new Set(visible.map((row) => row.regionId))
    const needle = query.trim().toLocaleLowerCase('ru')
    return [
      ...(regions.data ?? []).filter((region) => !needle || usedRegions.has(region.id) || `${region.name} ${names.region(region.name)}`.toLocaleLowerCase('ru').includes(needle)).map((region) => ({
        id: -region.id,
        parentId: null,
        data: { name: names.region(region.name), kind: 'region' as const },
      })),
      ...visible.map((row) => ({
        id: row.id,
        parentId: row.regionId == null ? null : -row.regionId,
        data: { name: names.subdivision(row.value), kind: 'pssi' as const },
      })),
    ]
  }, [rows, regions.data, query, names])
  const loadError = error ?? regions.error

  return (
    <section className="space-y-4" aria-label={t('subdivisions.title')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('subdivisions.graphHint')}</p>
        {canManage ? (
          <Button variant="outline" size="sm" asChild>
            <Link to="/configuration?subdivisions=1"><Settings />{t('subdivisions.manage')}</Link>
          </Button>
        ) : null}
      </div>
      <Input className="sm:max-w-md" aria-label={t('subdivisions.search')} placeholder={t('subdivisions.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
      {isPending || regions.isPending ? <p>{t('common.loading')}</p> : loadError ? (
        <p role="alert" className="text-destructive">{loadError.message}</p>
      ) : (
        <OrgTree<SubdivisionGraphItem>
          layout="canvas"
          nodes={nodes}
          ariaLabel={t('subdivisions.graph')}
          defaultExpanded="roots"
          labelOf={(node) => node.data.name}
          emptyState={<p>{t('subdivisions.empty')}</p>}
          renderNode={({ data, hasChildren, expanded, toggle, childCount }) => (
            <div className="flex w-64 items-center gap-3 rounded-xl border bg-card p-4 shadow-sm">
              {data.kind === 'region' ? <MapPin aria-hidden className="size-5 shrink-0 text-primary" /> : <Building2 aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 flex-1 break-words text-sm font-medium">{data.name}</span>
              {hasChildren ? (
                <Button size="icon" variant="ghost" aria-label={t(expanded ? 'subdivisions.collapse' : 'subdivisions.expand', { name: data.name })} aria-expanded={expanded} onClick={toggle}>
                  <span className="text-xs">{childCount}</span>
                  {expanded ? <ChevronDown /> : <ChevronRight />}
                </Button>
              ) : null}
            </div>
          )}
        />
      )}
    </section>
  )
}
