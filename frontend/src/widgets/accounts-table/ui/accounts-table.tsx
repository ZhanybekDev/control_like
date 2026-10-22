import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Plane, Search } from 'lucide-react'
import {
  Badge,
  Button,
  DEFAULT_PAGE_SIZE,
  Input,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowNumberCell,
  TableRowNumberHead,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/shared/ui'
import { formatBirthDate } from '@/shared/lib'
import {
  AccountAvatar,
  effectiveSubdivision,
  isSeconded,
  useAccounts,
  type Account,
} from '@/entities/account'
import { useCurrentUser, useHasPermission } from '@/entities/session'
import { AccountDetailsDialog } from '@/features/account-details'
import { EditAccountDialog } from '@/features/edit-account'
import { DeleteAccountButton } from '@/features/delete-account'
import { AccountRoleSelect } from '@/features/manage-users'
import {
  matchesAccountFilters,
  type AccountsFilters,
} from '@/features/filter-accounts'

function matchesQuery(account: Account, query: string): boolean {
  if (!query) return true
  const haystack = [
    account.username,
    account.fullName,
    account.pssiName,
    account.position,
    account.phone,
    account.telegramUsername,
    account.pin,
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
  // Base columns: Пользователь / ПССИ / Должность / Дата рождения. Admins also
  // get Роль + Действия.
  // +1 — колонка с номером строки.
  const columnCount = (isAdmin ? 6 : 4) + 1
  const { data: accounts, isLoading } = useAccounts()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)
  const [editing, setEditing] = useState<Account | null>(null)
  const [viewing, setViewing] = useState<Account | null>(null)
  const [appliedFilters, setAppliedFilters] = useState(filters)

  // Смена фильтра слева возвращает на первую страницу — как и смена поиска.
  // Правка состояния прямо в рендере, а не в эффекте: иначе один кадр рисуется
  // новой выборкой на старом номере страницы.
  if (filters !== appliedFilters) {
    setAppliedFilters(filters)
    setPage(1)
  }

  const filtered = useMemo(() => {
    if (!accounts) return []
    return accounts.filter(
      (account) =>
        matchesAccountFilters(account, filters) && matchesQuery(account, query),
    )
  }, [accounts, filters, query])

  // A query change collapses the view back to the first page so the user never
  // lands on an out-of-range page with nothing on it.
  const setQueryFromStart = (value: string) => {
    setQuery(value)
    setPage(1)
  }

  // Changing the page size also resets to the first page, keeping the visible
  // range predictable instead of landing mid-list.
  const setPageSizeFromStart = (value: number) => {
    setPageSize(value)
    setPage(1)
  }

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize)

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQueryFromStart(e.target.value)}
          placeholder={t('accounts.searchPlaceholder')}
          className="pl-8"
          aria-label={t('accounts.searchLabel')}
        />
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableRowNumberHead />
              <TableHead>{t('accounts.columns.user')}</TableHead>
              <TableHead>{t('accounts.columns.pssi')}</TableHead>
              <TableHead>{t('accounts.columns.position')}</TableHead>
              <TableHead>{t('accounts.columns.birthDate')}</TableHead>
              {isAdmin ? <TableHead>{t('accounts.columns.role')}</TableHead> : null}
              {isAdmin ? (
                <TableHead className="text-right">
                  {t('accounts.columns.actions')}
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              [0, 1, 2, 3, 4].map((n) => (
                <TableRow key={n}>
                  <TableCell colSpan={columnCount}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columnCount}
                  className="py-10 text-center text-muted-foreground"
                >
                  {accounts && accounts.length > 0
                    ? t('accounts.emptyFiltered')
                    : t('accounts.empty')}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((account, index) => (
                <TableRow key={account.id}>
                  {/* Сквозной по выборке, а не по странице: «1, 2, 3» на каждой
                      странице не даёт ни сослаться на строку, ни понять, сколько
                      уже просмотрено. */}
                  <TableRowNumberCell>{start + index + 1}</TableRowNumberCell>
                  <TableCell>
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
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {effectiveSubdivision(account) || '—'}
                    {/* Командировка называется прямо в строке: иначе кадровик,
                        отобравший район, не поймёт, почему человек оказался не
                        там, где числится. */}
                    {isSeconded(account) ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant="secondary"
                            className="ml-2 font-normal"
                          >
                            <Plane className="size-3" />
                            {t('secondment.badge')}
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t('secondment.homeIs', { name: account.pssiName })}
                          {account.secondedUntil
                            ? t('secondment.untilTooltip', {
                                date: formatBirthDate(account.secondedUntil),
                              })
                            : t('secondment.noEndTooltip')}
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {account.position || '—'}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <AccountRoleSelect
                        account={account}
                        currentUsername={me?.username}
                      />
                    </TableCell>
                  ) : null}
                  {isAdmin ? (
                    <TableCell>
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
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {filtered.length > 0 ? (
        <Pagination
          page={currentPage}
          pageCount={pageCount}
          pageSize={pageSize}
          rangeStart={start + 1}
          rangeEnd={Math.min(start + pageSize, filtered.length)}
          total={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSizeFromStart}
        />
      ) : null}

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
