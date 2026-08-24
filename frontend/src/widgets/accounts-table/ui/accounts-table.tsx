import { useMemo, useState } from 'react'
import { Pencil, Search } from 'lucide-react'
import {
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/shared/ui'
import { formatBirthDate } from '@/shared/lib'
import { AccountAvatar, useAccounts, type Account } from '@/entities/account'
import { useCurrentUser, useIsAdmin } from '@/entities/session'
import { AccountDetailsDialog } from '@/features/account-details'
import { EditAccountDialog } from '@/features/edit-account'
import { DeleteAccountButton } from '@/features/delete-account'
import { AccountRoleSelect } from '@/features/manage-users'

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

export function AccountsTable() {
  const isAdmin = useIsAdmin()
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

  const filtered = useMemo(() => {
    if (!accounts) return []
    return accounts.filter((account) => matchesQuery(account, query))
  }, [accounts, query])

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
          placeholder="Поиск: ФИО, ПССИ, должность, телефон…"
          className="pl-8"
          aria-label="Поиск по пользователям"
        />
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12 text-right">№</TableHead>
              <TableHead>Пользователь</TableHead>
              <TableHead>ПССИ</TableHead>
              <TableHead>Должность</TableHead>
              <TableHead>Дата рождения</TableHead>
              {isAdmin ? <TableHead>Роль</TableHead> : null}
              {isAdmin ? (
                <TableHead className="text-right">Действия</TableHead>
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
                    ? 'Ничего не найдено по заданному фильтру.'
                    : 'Пока нет ни одного пользователя. Добавь первого сверху.'}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((account, index) => (
                <TableRow key={account.id}>
                  {/* Сквозной по выборке, а не по странице: «1, 2, 3» на каждой
                      странице не даёт ни сослаться на строку, ни понять, сколько
                      уже просмотрено. */}
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {start + index + 1}
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => setViewing(account)}
                      className="flex items-center gap-3 text-left transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none"
                      title="Полная информация"
                    >
                      <AccountAvatar
                        account={account}
                        className="size-9 text-xs"
                      />
                      <span className="min-w-0 truncate font-medium">
                        {account.fullName || `@${account.username}`}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {account.pssiName || '—'}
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
                              aria-label="Изменить"
                              onClick={() => setEditing(account)}
                            >
                              <Pencil />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Изменить</TooltipContent>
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
