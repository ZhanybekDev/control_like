import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Search } from 'lucide-react'
import {
  Button,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  UserAvatar,
} from '@/shared/ui'
import { cn, formatBirthDate } from '@/shared/lib'
import { useAccounts, type Account } from '@/entities/account'
import { useIsAdmin } from '@/entities/session'
import { AccountSubscription } from '@/features/account-subscription'
import { AccountDetailsDialog } from '@/features/account-details'
import { EditAccountDialog } from '@/features/edit-account'
import { DeleteAccountButton } from '@/features/delete-account'
import { ToggleAccountSwitch } from '@/features/toggle-account'

const PAGE_SIZE = 20

type StatusFilter = 'all' | 'active' | 'inactive'
type SubscriptionFilter = 'all' | 'yes' | 'no' | 'unknown'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'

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

function matchesStatus(account: Account, status: StatusFilter): boolean {
  if (status === 'active') return account.isActive
  if (status === 'inactive') return !account.isActive
  return true
}

function matchesSubscription(
  account: Account,
  sub: SubscriptionFilter,
): boolean {
  if (sub === 'yes') return account.isSubscribed === true
  if (sub === 'no') return account.isSubscribed === false
  if (sub === 'unknown') return account.isSubscribed === null
  return true
}

export function AccountsTable() {
  const isAdmin = useIsAdmin()
  // The "Действия" column only exists for admins, so the colspan shrinks by one.
  const columnCount = isAdmin ? 9 : 8
  const { data: accounts, isLoading } = useAccounts()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [subscription, setSubscription] = useState<SubscriptionFilter>('all')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Account | null>(null)
  const [viewing, setViewing] = useState<Account | null>(null)

  const filtered = useMemo(() => {
    if (!accounts) return []
    return accounts.filter(
      (account) =>
        matchesStatus(account, status) &&
        matchesSubscription(account, subscription) &&
        matchesQuery(account, query),
    )
  }, [accounts, status, subscription, query])

  // Every filter change collapses the view back to the first page so the user
  // never lands on an out-of-range page with nothing on it.
  const setQueryFromStart = (value: string) => {
    setQuery(value)
    setPage(1)
  }
  const setStatusFromStart = (value: StatusFilter) => {
    setStatus(value)
    setPage(1)
  }
  const setSubscriptionFromStart = (value: SubscriptionFilter) => {
    setSubscription(value)
    setPage(1)
  }

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * PAGE_SIZE
  const rows = filtered.slice(start, start + PAGE_SIZE)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQueryFromStart(e.target.value)}
            placeholder="Поиск: имя, username, ПССИ, телефон…"
            className="pl-8"
            aria-label="Поиск по пользователям"
          />
        </div>
        <select
          className={selectClass}
          value={status}
          onChange={(e) => setStatusFromStart(e.target.value as StatusFilter)}
          aria-label="Фильтр по статусу"
        >
          <option value="all">Все статусы</option>
          <option value="active">Активные</option>
          <option value="inactive">Выключенные</option>
        </select>
        <select
          className={selectClass}
          value={subscription}
          onChange={(e) =>
            setSubscriptionFromStart(e.target.value as SubscriptionFilter)
          }
          aria-label="Фильтр по подписке"
        >
          <option value="all">Любая подписка</option>
          <option value="yes">Подписаны</option>
          <option value="no">Не подписаны</option>
          <option value="unknown">Не проверено</option>
        </select>
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Пользователь</TableHead>
              <TableHead>ПССИ</TableHead>
              <TableHead>Должность</TableHead>
              <TableHead>Телефон</TableHead>
              <TableHead>ПИН</TableHead>
              <TableHead>Дата рождения</TableHead>
              <TableHead>Подписка</TableHead>
              <TableHead>Статус</TableHead>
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
              rows.map((account) => (
                <TableRow key={account.id}>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => setViewing(account)}
                      className="flex items-center gap-3 text-left transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none"
                      title="Полная информация"
                    >
                      <UserAvatar
                        name={account.fullName || account.username}
                        className="size-9 text-xs"
                      />
                      <span className="flex flex-col">
                        <span className="font-medium">@{account.username}</span>
                        {account.fullName ? (
                          <span className="text-xs text-muted-foreground">
                            {account.fullName}
                          </span>
                        ) : null}
                        {account.telegramUsername ? (
                          <span className="text-xs text-muted-foreground">
                            TG @{account.telegramUsername}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {account.pssiName || '—'}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {account.position || '—'}
                  </TableCell>
                  <TableCell className="tabular-nums">{account.phone}</TableCell>
                  <TableCell className="tabular-nums">
                    {account.pin || '—'}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
                  </TableCell>
                  <TableCell>
                    <AccountSubscription account={account} readOnly={!isAdmin} />
                  </TableCell>
                  <TableCell>
                    <ToggleAccountSwitch account={account} readOnly={!isAdmin} />
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Изменить"
                          onClick={() => setEditing(account)}
                        >
                          <Pencil />
                        </Button>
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} из{' '}
            {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <span className={cn(pageCount === 1 && 'hidden')}>
              Стр. {currentPage} из {pageCount}
            </span>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Предыдущая страница"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Следующая страница"
              disabled={currentPage >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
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
