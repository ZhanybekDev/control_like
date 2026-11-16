import {
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from 'react'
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
import { formatBirthDate, useNearViewport } from '@/shared/lib'
import {
  AccountAvatar,
  isSeconded,
  SecondmentDetails,
  useAccounts,
  type Account,
} from '@/entities/account'
import { useCurrentUser, useHasPermission } from '@/entities/session'
import {
  useNameLabels,
  useSubdivisionHierarchy,
  type ConfigOption,
  type NameLabels,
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

// Производительность. В таблице ~500 сотрудников, у админа в каждой строке —
// выпадающий список ролей и кнопки с подсказками. Поэтому:
// - содержимое свёрнутого региона и отдела не монтируется вовсе. Раньше оно
//   лишь сжималось до нулевой высоты: все виртуальные списки оказывались в
//   одной точке у верха окна, каждый считал себя видимым и рисовал все строки —
//   ~18 тыс. DOM-узлов и секунда «зависания» при входе на страницу;
// - регион, отдел и строка мемоизированы, а обработчики стабильны: щелчок по
//   одному заголовку перерисовывает только его, а не всю таблицу;
// - поиск фильтрует по отложенному значению (`useDeferredValue`), поэтому поле
//   ввода откликается сразу, а таблица догоняет следом.

type AccountGroup = { name: string; members: Account[] }
type RegionGroup = { name: string; subdivisions: AccountGroup[]; count: number }

// Появление развёрнутого содержимого. Сворачивание мгновенное: содержимое
// размонтируется, анимировать уже нечего.
const REVEAL_ANIMATION = 'animate-in fade-in-0 slide-in-from-top-1 duration-200'

const ADMIN_COLUMNS = {
  '--accounts-grid': '3rem minmax(20rem,2fr) minmax(12rem,1fr) minmax(18rem,1.5fr) 9rem 13rem 6rem',
  '--accounts-min-width': '80rem',
} as CSSProperties

const USER_COLUMNS = {
  '--accounts-grid': '3rem minmax(20rem,2fr) minmax(12rem,1fr) minmax(18rem,1.5fr) 9rem',
  '--accounts-min-width': '60rem',
} as CSSProperties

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
  names: NameLabels,
): boolean {
  if (!query) return true
  // Ищем и по исходному значению, и по переводу: «Нарын» найдёт и
  // «Нарын шаардык САКБ», и «ПССИ г. Нарын».
  const haystack = [
    account.username,
    account.fullName,
    account.pssiName,
    account.pssiName && names.subdivision(account.pssiName),
    account.secondedTo,
    account.secondedTo && names.subdivision(account.secondedTo),
    account.position,
    account.position && names.position(account.position),
    account.phone,
    account.telegramUsername,
    ...accountRegions(account, subdivisions).flatMap((region) => [region.name, names.region(region.name)]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(query.toLowerCase())
}

type RowContext = {
  isAdmin: boolean
  currentUsername: string | undefined
  rowNumberById: ReadonlyMap<number, number>
  onView: (account: Account) => void
  onEdit: (account: Account) => void
}

const AccountRowCells = memo(function AccountRowCells({
  account,
  rowNumber,
  isAdmin,
  currentUsername,
  onView,
  onEdit,
}: {
  account: Account
  rowNumber: number | undefined
} & Omit<RowContext, 'rowNumberById'>) {
  const { t } = useTranslation()
  const names = useNameLabels()
  return (
    <>
      <div role="cell" className="border-r px-2 py-3 text-center tabular-nums text-muted-foreground">{rowNumber}</div>
      <div role="cell" className="min-w-0 whitespace-normal px-2 py-2">
        <button
          type="button"
          onClick={() => onView(account)}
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
            <SecondmentDetails account={account} showOrigin subdivisionLabel={names.subdivision} />
          </div>
        ) : (
          (account.pssiName && names.subdivision(account.pssiName)) || '—'
        )}
      </div>
      <div role="cell" className="min-w-0 whitespace-normal px-2 py-2">
        {(account.position && names.position(account.position)) || '—'}
      </div>
      <div role="cell" className="px-2 py-2 tabular-nums">
        {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
      </div>
      {isAdmin ? (
        <div role="cell" className="min-w-0 px-2 py-2">
          <AccountRoleSelect
            account={account}
            currentUsername={currentUsername}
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
                  onClick={() => onEdit(account)}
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
  )
})

const SubdivisionGroup = memo(function SubdivisionGroup({
  group,
  collapsed,
  onToggle,
  isAdmin,
  currentUsername,
  rowNumberById,
  onView,
  onEdit,
}: {
  group: AccountGroup
  collapsed: boolean
  onToggle: (name: string) => void
} & RowContext) {
  const names = useNameLabels()
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <button
        type="button"
        className="flex w-full items-center gap-3 bg-muted/70 px-4 py-3.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => onToggle(group.name)}
        aria-expanded={!collapsed}
      >
        <span className="grid size-7 place-items-center rounded-md bg-background text-muted-foreground shadow-sm">
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
        </span>
        <span className="font-semibold">{names.subdivision(group.name)}</span>
        <Badge variant="secondary" className="ml-auto gap-1 bg-background font-normal shadow-sm">
          <Users className="size-3" />
          {group.members.length}
        </Badge>
      </button>
      {collapsed ? null : (
        <GroupRows
          members={group.members}
          isAdmin={isAdmin}
          currentUsername={currentUsername}
          rowNumberById={rowNumberById}
          onView={onView}
          onEdit={onEdit}
        />
      )}
    </section>
  )
})

// Высота строки и шапки таблицы — только для заглушки, пока группа далеко за
// экраном. Точность не важна: заглушка заменяется строками раньше, чем до неё
// дойдёт прокрутка.
const ESTIMATED_ROW_HEIGHT = 52
const ESTIMATED_TABLE_CHROME = 70

function GroupRows({
  members,
  isAdmin,
  currentUsername,
  rowNumberById,
  onView,
  onEdit,
}: { members: Account[] } & RowContext) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  // Мелкие группы виртуальный список не спасает: на первом рендере он
  // отрисовывает экран строк, а в отделе их 4–9. Поэтому группы ниже экрана
  // строятся только при приближении прокрутки — «Развернуть все» больше не
  // создаёт сразу все ~500 строк.
  const near = useNearViewport(ref)

  if (!near) {
    return (
      <div
        ref={ref}
        aria-hidden
        className="bg-muted/25"
        style={{ height: members.length * ESTIMATED_ROW_HEIGHT + ESTIMATED_TABLE_CHROME }}
      />
    )
  }

  return (
    <div ref={ref} className={`bg-muted/25 p-2 sm:p-3 ${REVEAL_ANIMATION}`}>
      <div
        className="overflow-x-auto rounded-lg bg-background"
        role="table"
        style={isAdmin ? ADMIN_COLUMNS : USER_COLUMNS}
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
          data={members}
          as={VirtualTableBody}
          item={VirtualTableRow}
          bufferSize={480}
        >
          {(account) => (
            <AccountRowCells
              account={account}
              rowNumber={rowNumberById.get(account.id)}
              isAdmin={isAdmin}
              currentUsername={currentUsername}
              onView={onView}
              onEdit={onEdit}
            />
          )}
        </WindowVirtualizer>
      </div>
    </div>
  )
}

const RegionSection = memo(function RegionSection({
  region,
  open,
  onToggle,
  openGroups,
  onToggleGroup,
  ...rowContext
}: {
  region: RegionGroup
  open: boolean
  onToggle: (name: string) => void
  openGroups: ReadonlySet<string>
  onToggleGroup: (name: string) => void
} & RowContext) {
  const names = useNameLabels()
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <button
        type="button"
        className="flex w-full items-center gap-3 bg-muted px-4 py-4 text-left transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => onToggle(region.name)}
        aria-expanded={open}
      >
        <span className="grid size-8 place-items-center rounded-lg bg-background shadow-sm">
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </span>
        <span className="font-semibold">{names.region(region.name)}</span>
        <Badge className="ml-auto gap-1 font-normal"><Users className="size-3" />{region.count}</Badge>
      </button>
      {open ? (
        <div className={`space-y-3 bg-muted/20 p-3 ${REVEAL_ANIMATION}`}>
          {region.subdivisions.map((group) => (
            <SubdivisionGroup
              key={group.name}
              group={group}
              collapsed={!openGroups.has(group.name)}
              onToggle={onToggleGroup}
              {...rowContext}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
})

export function AccountsTable({ filters }: { filters: AccountsFilters }) {
  const { t } = useTranslation()
  const isAdmin = useHasPermission('accounts.manage')
  const { data: me } = useCurrentUser()
  const { data: accounts, isLoading } = useAccounts()
  const hierarchy = useSubdivisionHierarchy()
  const names = useNameLabels()
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped')
  const [openRegions, setOpenRegions] = useState<Set<string>>(() => new Set())
  // Отделы внутри области свёрнуты, пока их не откроют: открытая область
  // показывает только список отделов, а не сотни строк сразу.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set())
  const [flatCollapsed, setFlatCollapsed] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [viewing, setViewing] = useState<Account | null>(null)

  const filtered = useMemo(() => {
    if (!accounts) return []
    const subdivisions = hierarchy.data ?? []
    return accounts.filter(
      (account) =>
        matchesAccountFilters(account, filters, hierarchy.data) &&
        matchesQuery(account, deferredQuery, subdivisions, names),
    )
  }, [accounts, filters, deferredQuery, hierarchy.data, names])

  const groups = useMemo(() => {
    const grouped = new Map<string, Account[]>()
    for (const account of filtered) {
      const name = account.pssiName || t('accounts.withoutPssi')
      const group = grouped.get(name)
      if (group) group.push(account)
      else grouped.set(name, [account])
    }
    // Порядок — по названию на языке сайта, как его и видят в заголовках.
    return [...grouped.entries()]
      .sort(([left], [right]) => names.subdivision(left).localeCompare(names.subdivision(right), 'ru'))
      .map(([name, members]) => ({
        name,
        members: members.sort((left, right) =>
          (left.fullName || left.username).localeCompare(
            right.fullName || right.username,
            'ru',
          ),
        ),
      }))
  }, [filtered, t, names])

  const regionGroups = useMemo<RegionGroup[]>(() => {
    const regionBySubdivision = new Map(
      (hierarchy.data ?? []).map((item) => [
        item.value,
        item.region?.name ?? t('accounts.withoutRegion'),
      ]),
    )
    const regions = new Map<string, AccountGroup[]>()
    for (const group of groups) {
      const region = regionBySubdivision.get(group.name) ?? t('accounts.withoutRegion')
      const subdivisions = regions.get(region)
      if (subdivisions) subdivisions.push(group)
      else regions.set(region, [group])
    }
    return [...regions.entries()]
      .sort(([left], [right]) => names.region(left).localeCompare(names.region(right), 'ru'))
      .map(([name, subdivisions]) => ({
        name,
        subdivisions,
        count: subdivisions.reduce((total, item) => total + item.members.length, 0),
      }))
  }, [groups, hierarchy.data, t, names])

  const flatGroup = useMemo<AccountGroup>(
    () => ({ name: t('accounts.allUsers'), members: filtered }),
    [filtered, t],
  )

  const allRegionsExpanded = regionGroups.every(
    (region) =>
      openRegions.has(region.name) &&
      region.subdivisions.every((group) => openGroups.has(group.name)),
  )
  const rowNumberById = useMemo(
    () => new Map(
      (viewMode === 'flat'
        ? filtered
        : regionGroups.flatMap((region) => region.subdivisions.flatMap((group) => group.members))
      ).map((account, index) => [account.id, index + 1]),
    ),
    [filtered, regionGroups, viewMode],
  )

  const toggleGroup = useCallback((name: string) => {
    setOpenGroups((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }, [])

  const toggleRegion = useCallback((name: string) => {
    setOpenRegions((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }, [])

  // «Развернуть все» открывает и области, и отделы в них; «Свернуть все» —
  // закрывает всё.
  const toggleAllRegions = () => {
    if (allRegionsExpanded) {
      setOpenRegions(new Set())
      setOpenGroups(new Set())
      return
    }
    setOpenRegions(new Set(regionGroups.map((region) => region.name)))
    setOpenGroups(
      new Set(regionGroups.flatMap((region) => region.subdivisions.map((group) => group.name))),
    )
  }
  const toggleFlat = useCallback(() => setFlatCollapsed((current) => !current), [])

  // `setEditing`/`setViewing` стабильны — мемоизированные строки не
  // перерисовываются из-за новых функций на каждом рендере таблицы.
  const rowContext: RowContext = {
    isAdmin,
    currentUsername: me?.username,
    rowNumberById,
    onView: setViewing,
    onEdit: setEditing,
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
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
      ) : viewMode === 'grouped' ? (
        <div className="space-y-3">
          {regionGroups.map((region) => (
            <RegionSection
              key={region.name}
              region={region}
              open={openRegions.has(region.name)}
              onToggle={toggleRegion}
              openGroups={openGroups}
              onToggleGroup={toggleGroup}
              {...rowContext}
            />
          ))}
        </div>
      ) : (
        <SubdivisionGroup
          group={flatGroup}
          collapsed={flatCollapsed}
          onToggle={toggleFlat}
          {...rowContext}
        />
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
