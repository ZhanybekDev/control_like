import { useMemo, useState, type CSSProperties, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import {
  WindowVirtualizer,
  type CustomContainerComponentProps,
  type CustomItemComponentProps,
} from 'virtua'
import { ChevronDown, ChevronRight, ChevronsUpDown, Layers3, List, Pencil, Plane, Search, Users } from 'lucide-react'
import {
  Badge,
  Button,
  Input,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/shared/ui'
import { formatBirthDate } from '@/shared/lib'
import {
  AccountAvatar,
  isSeconded,
  SecondmentDetails,
  useAccounts,
  type Account,
} from '@/entities/account'
import { useCurrentUser, useHasPermission } from '@/entities/session'
import {
  useSubdivisionHierarchy,
  type ConfigOption,
} from '@/entities/config-option'
import { AccountDetailsDialog } from '@/features/account-details'
import { EditAccountDialog } from '@/features/edit-account'
import { DeleteAccountButton } from '@/features/delete-account'
import { AccountRoleSelect } from '@/features/manage-users'
import {
  matchesAccountFilters,
  accountRegions,
  type AccountsFilters,
} from '@/features/filter-accounts'

function VirtualTableRow({ children, ref, style }: CustomItemComponentProps) {
  return (
    <div
      ref={ref as Ref<HTMLDivElement>}
      style={style}
      role="row"
      className="grid w-full [min-width:var(--accounts-min-width)] [grid-template-columns:var(--accounts-grid)] border-b transition-colors even:bg-muted/25 hover:bg-muted/60"
    >
      {children}
    </div>
  )
}

function VirtualTableBody({ children, ref, style }: CustomContainerComponentProps) {
  return (
    <div
      ref={ref as Ref<HTMLDivElement>}
      style={style}
      role="rowgroup"
      className="w-full"
    >
      {children}
    </div>
  )
}

function matchesQuery(
  account: Account,
  query: string,
  subdivisions: readonly ConfigOption[],
): boolean {
  if (!query) return true
  const haystack = [
    account.username,
    account.fullName,
    account.pssiName,
    account.secondedTo,
    account.position,
    account.phone,
    account.telegramUsername,
    account.pin,
    ...accountRegions(account, subdivisions).map((region) => region.name),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(query.toLowerCase())
}

export function AccountsTable({ filters }: { filters: AccountsFilters }) {
  const { t } = useTranslation()
  const isAdmin = useHasPermission('accounts.manage')
  const { data: me } = useCurrentUser()
  const { data: accounts, isLoading } = useAccounts()
  const hierarchy = useSubdivisionHierarchy()
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped')
  const [openRegions, setOpenRegions] = useState<Set<string>>(() => new Set())
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(),
  )
  const [editing, setEditing] = useState<Account | null>(null)
  const [viewing, setViewing] = useState<Account | null>(null)

  const filtered = useMemo(() => {
    if (!accounts) return []
    return accounts.filter(
      (account) =>
        matchesAccountFilters(account, filters, hierarchy.data) &&
        matchesQuery(account, query, hierarchy.data ?? []),
    )
  }, [accounts, filters, query, hierarchy.data])

  const groups = useMemo(() => {
    const subdivisionName = new Map(
      (hierarchy.data ?? []).map((item) => [item.id, item.value]),
    )
    const grouped = new Map<string, { subdivisionId?: number; name: string; members: Account[] }>()
    for (const account of filtered) {
      const name = (account.subdivisionId == null
        ? account.pssiName
        : subdivisionName.get(account.subdivisionId)) || t('accounts.withoutPssi')
      const key = account.subdivisionId == null ? `legacy:${name}` : String(account.subdivisionId)
      const group = grouped.get(key)
      if (group) group.members.push(account)
      else grouped.set(key, { subdivisionId: account.subdivisionId, name, members: [account] })
    }
    return [...grouped.entries()]
      .sort(([, left], [, right]) => left.name.localeCompare(right.name, 'ru'))
      .map(([, { subdivisionId, name, members }]) => ({
        subdivisionId,
        name,
        members: members.sort((left, right) =>
          (left.fullName || left.username).localeCompare(
            right.fullName || right.username,
            'ru',
          ),
        ),
      }))
  }, [filtered, hierarchy.data, t])

  const regionGroups = useMemo(() => {
    const regionBySubdivision = new Map(
      (hierarchy.data ?? []).map((item) => [
        item.id,
        item.region?.name ?? 'Бишкек',
      ]),
    )
    const legacyRegionByName = new Map(
      (hierarchy.data ?? []).map((item) => [
        item.value,
        item.region?.name ?? 'Бишкек',
      ]),
    )
    const regions = new Map<string, typeof groups>()
    for (const group of groups) {
      const region = (group.subdivisionId == null
        ? legacyRegionByName.get(group.name)
        : regionBySubdivision.get(group.subdivisionId)) ?? 'Бишкек'
      const subdivisions = regions.get(region)
      if (subdivisions) subdivisions.push(group)
      else regions.set(region, [group])
    }
    return [...regions.entries()]
      .sort(([left], [right]) => left.localeCompare(right, 'ru'))
      .map(([name, subdivisions]) => ({
        name,
        subdivisions,
        count: subdivisions.reduce((total, item) => total + item.members.length, 0),
      }))
  }, [groups, hierarchy.data, t])

  const allRegionsExpanded = regionGroups.every((region) => openRegions.has(region.name))
  const rowNumberById = useMemo(
    () => new Map(
      (viewMode === 'flat'
        ? filtered
        : regionGroups.flatMap((region) => region.subdivisions.flatMap((group) => group.members))
      ).map((account, index) => [account.id, index + 1]),
    ),
    [filtered, regionGroups, viewMode],
  )

  const setQueryFromStart = (value: string) => {
    setQuery(value)
  }

  const toggleGroup = (name: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const toggleRegion = (name: string) => {
    setOpenRegions((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const toggleAllRegions = () => {
    setOpenRegions(
      allRegionsExpanded
        ? new Set()
        : new Set(regionGroups.map((region) => region.name)),
    )
  }

  const containers = viewMode === 'grouped'
    ? regionGroups
    : [{
        name: '',
        subdivisions: [{ name: t('accounts.allUsers'), members: filtered }],
        count: filtered.length,
      }]

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQueryFromStart(e.target.value)}
            placeholder={t('accounts.searchPlaceholder')}
            className="pl-8"
            aria-label={t('accounts.searchLabel')}
          />
        </div>
        <div className="flex rounded-lg border bg-muted/40 p-1">
          <Button type="button" size="sm" variant={viewMode === 'grouped' ? 'secondary' : 'ghost'} onClick={() => setViewMode('grouped')}>
            <Layers3 />
            {t('accounts.groupedView')}
          </Button>
          <Button type="button" size="sm" variant={viewMode === 'flat' ? 'secondary' : 'ghost'} onClick={() => setViewMode('flat')}>
            <List />
            {t('accounts.flatView')}
          </Button>
        </div>
        {groups.length > 0 && viewMode === 'grouped' ? (
          <Button type="button" variant="outline" onClick={toggleAllRegions}>
            <ChevronsUpDown />
            {t(allRegionsExpanded ? 'accounts.collapseAll' : 'accounts.expandAll')}
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border py-10 text-center text-muted-foreground">
          {accounts && accounts.length > 0
            ? t('accounts.emptyFiltered')
            : t('accounts.empty')}
        </div>
      ) : (
        <div className="space-y-3">
          {containers.map((container) => {
            const regionOpen = viewMode === 'flat' || openRegions.has(container.name)
            return <section key={container.name || 'flat'} className={viewMode === 'grouped' ? 'overflow-hidden rounded-xl border bg-card shadow-sm' : ''}>
              {viewMode === 'grouped' ? (
                <button type="button" className="flex w-full items-center gap-3 bg-muted px-4 py-4 text-left transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={() => toggleRegion(container.name)} aria-expanded={regionOpen}>
                  <span className="grid size-8 place-items-center rounded-lg bg-background shadow-sm">
                    {regionOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </span>
                  <span className="font-semibold">{container.name}</span>
                  <Badge className="ml-auto gap-1 font-normal"><Users className="size-3" />{container.count}</Badge>
                </button>
              ) : null}
              <div inert={!regionOpen} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${regionOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                <div className="overflow-hidden">
                  <div className={viewMode === 'grouped' ? 'space-y-3 bg-muted/20 p-3' : 'space-y-3'}>
          {container.subdivisions.map((group) => {
            const collapsed = collapsedGroups.has(group.name)
            return (
              <section key={group.name} className="overflow-hidden rounded-xl border bg-card shadow-sm">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 bg-muted/70 px-4 py-3.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => toggleGroup(group.name)}
                  aria-expanded={!collapsed}
                >
                  <span className="grid size-7 place-items-center rounded-md bg-background text-muted-foreground shadow-sm">
                    {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                  </span>
                  <span className="font-semibold">{group.name}</span>
                  <Badge variant="secondary" className="ml-auto gap-1 bg-background font-normal shadow-sm">
                    <Users className="size-3" />
                    {group.members.length}
                  </Badge>
                </button>
                <div inert={collapsed} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}>
                  <div className="overflow-hidden">
                    <div className="bg-muted/25 p-2 sm:p-3">
                      <div
                        className="overflow-x-auto rounded-lg bg-background"
                        role="table"
                        style={{
                          '--accounts-grid': isAdmin
                            ? '3rem minmax(20rem,2fr) minmax(12rem,1fr) minmax(18rem,1.5fr) 9rem 13rem 6rem'
                            : '3rem minmax(20rem,2fr) minmax(12rem,1fr) minmax(18rem,1.5fr) 9rem',
                          '--accounts-min-width': isAdmin ? '80rem' : '60rem',
                        } as CSSProperties}
                      >
                          <div role="rowgroup" className="w-full [min-width:var(--accounts-min-width)]">
                            <div role="row" className="grid w-full [grid-template-columns:var(--accounts-grid)] border-b text-muted-foreground">
                              <div role="columnheader" className="border-r px-2 py-3 text-center font-medium">№</div>
                              <div role="columnheader" className="px-2 py-3 font-medium">{t('accounts.columns.user')}</div>
                              <div role="columnheader" className="px-2 py-3 font-medium">{t('accounts.columns.pssi')}</div>
                              <div role="columnheader" className="px-2 py-3 font-medium">{t('accounts.columns.position')}</div>
                              <div role="columnheader" className="px-2 py-3 font-medium">{t('accounts.columns.birthDate')}</div>
                              {isAdmin ? <div role="columnheader" className="px-2 py-3 font-medium">{t('accounts.columns.role')}</div> : null}
                              {isAdmin ? <div role="columnheader" className="px-2 py-3 text-right font-medium">{t('accounts.columns.actions')}</div> : null}
                            </div>
                          </div>
                          <WindowVirtualizer
                            data={group.members}
                            as={VirtualTableBody}
                            item={VirtualTableRow}
                            bufferSize={480}
                          >
                            {(account) => (
                <>
                  <div role="cell" className="border-r px-2 py-3 text-center tabular-nums text-muted-foreground">{rowNumberById.get(account.id)}</div>
                  <div role="cell" className="min-w-0 whitespace-normal px-2 py-2">
                    <button
                      type="button"
                      onClick={() => setViewing(account)}
                      className="flex items-center gap-3 text-left transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none"
                      title={t('accounts.fullInfo')}
                    >
                      <AccountAvatar
                        account={account}
                        className="size-9 text-xs"
                      />
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="truncate font-medium">
                          {account.fullName || `@${account.username}`}
                        </span>
                        {account.isContractor ? (
                          <Badge variant="outline" className="font-normal">
                            {t('accounts.contractor.badge')}
                          </Badge>
                        ) : null}
                      </span>
                    </button>
                  </div>
                  <div role="cell" className="min-w-0 whitespace-normal px-2 py-2">
                    {isSeconded(account) ? (
                      <div className="space-y-1.5">
                        <Badge variant="secondary" className="font-normal">
                          <Plane className="size-3" />
                          {t('secondment.badge')}
                        </Badge>
                        <SecondmentDetails account={account} showOrigin />
                      </div>
                    ) : (
                      account.pssiName || '—'
                    )}
                  </div>
                  <div role="cell" className="min-w-0 whitespace-normal px-2 py-2">
                    {account.position || '—'}
                  </div>
                  <div role="cell" className="px-2 py-2 tabular-nums">
                    {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
                  </div>
                  {isAdmin ? (
                    <div role="cell" className="min-w-0 px-2 py-2">
                      <AccountRoleSelect
                        account={account}
                        currentUsername={me?.username}
                      />
                    </div>
                  ) : null}
                  {isAdmin ? (
                    <div role="cell" className="px-2 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={t('common.edit')}
                              onClick={() => setEditing(account)}
                            >
                              <Pencil />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t('common.edit')}</TooltipContent>
                        </Tooltip>
                        <DeleteAccountButton account={account} />
                      </div>
                    </div>
                  ) : null}
                </>
                            )}
                          </WindowVirtualizer>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )
          })}
                  </div>
                </div>
              </div>
            </section>
          })}
        </div>
      )}

      <EditAccountDialog
        account={editing}
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      />

      <AccountDetailsDialog
        account={viewing}
        open={viewing !== null}
        onOpenChange={(open) => {
          if (!open) setViewing(null)
        }}
      />
    </div>
  )
}
