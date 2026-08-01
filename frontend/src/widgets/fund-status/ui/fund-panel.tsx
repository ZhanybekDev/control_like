import { useMemo, useState, type ReactNode } from 'react'
import { Check, Clock, Loader2, TriangleAlert } from 'lucide-react'
import {
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'
import { ENV } from '@/shared/config'
import { APP_TIME_ZONE } from '@/shared/lib'
import { AccountAvatar, useAccounts, type Account } from '@/entities/account'
import {
  useFundContributions,
  useFundSettings,
  type FundContribution,
} from '@/entities/fund'
import { FundSettingsEditor } from '@/features/manage-fund-settings'

const MONTHS_PREPOSITIONAL = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
] as const

// Период — 'YYYY-MM' в зоне приложения, как на бэкенде: через UTC первые часы
// месяца попали бы в предыдущий период.
function currentPeriod(now: Date): string {
  const [year, month] = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  })
    .format(now)
    .split('-')
  return `${year}-${month}`
}

function periodLabel(period: string): string {
  const month = Number(period.split('-')[1])
  return MONTHS_PREPOSITIONAL[month - 1]
}

function paidAtLabel(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function PersonRow({
  account,
  children,
  onClick,
}: {
  account: Account
  children?: ReactNode
  onClick?: () => void
}) {
  const content = (
    <>
      <AccountAvatar account={account} className="size-9 shrink-0" />
      <span className="min-w-0 flex-1 space-y-0.5 text-left">
        <span className="block truncate text-sm font-medium">
          {account.fullName ?? account.username}
        </span>
        {children}
      </span>
    </>
  )

  if (!onClick) {
    return <li className="flex items-center gap-3 p-2">{content}</li>
  }

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 rounded-lg p-2 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {content}
      </button>
    </li>
  )
}

export function FundPanel() {
  const period = useMemo(() => currentPeriod(new Date()), [])
  const [receiptOf, setReceiptOf] = useState<FundContribution | null>(null)

  const accountsQuery = useAccounts()
  const settingsQuery = useFundSettings()
  const contributionsQuery = useFundContributions(period)

  const members = useMemo(
    () => (accountsQuery.data ?? []).filter((account) => account.isActive),
    [accountsQuery.data],
  )

  const byAccount = useMemo(
    () =>
      new Map((contributionsQuery.data ?? []).map((row) => [row.accountId, row])),
    [contributionsQuery.data],
  )

  const { paid, unpaid } = useMemo(() => {
    const paidList: { account: Account; contribution: FundContribution }[] = []
    const unpaidList: Account[] = []
    for (const account of members) {
      const contribution = byAccount.get(account.id)
      if (contribution) paidList.push({ account, contribution })
      else unpaidList.push(account)
    }
    return { paid: paidList, unpaid: unpaidList }
  }, [members, byAccount])

  const amount = settingsQuery.data?.amount ?? null

  return (
    <div className="space-y-6">
      <FundSettingsEditor />

      <div className="border-t pt-6">
        <h2 className="mb-4 text-sm font-medium">
          Кто скинулся в {periodLabel(period)}
          {amount === null ? '' : ` · ${amount} сом с человека`}
        </h2>

        {accountsQuery.isPending || contributionsQuery.isPending ? (
          <div className="flex items-center gap-2 py-6 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Загрузка…
          </div>
        ) : accountsQuery.isError || contributionsQuery.isError ? (
          <div className="flex items-center gap-2 py-6 text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            Не удалось загрузить взносы.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Check className="size-4" />
                Скинулись
                <Badge variant="secondary">{paid.length}</Badge>
              </h3>
              {paid.length === 0 ? (
                <p className="text-sm text-muted-foreground">Пока никто.</p>
              ) : (
                <ul className="space-y-1">
                  {paid.map(({ account, contribution }) => (
                    <PersonRow
                      key={account.id}
                      account={account}
                      onClick={() => setReceiptOf(contribution)}
                    >
                      <span className="block text-xs text-muted-foreground">
                        {paidAtLabel(contribution.paidAt)}
                      </span>
                    </PersonRow>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Clock className="size-4" />
                Не скинулись
                <Badge variant="secondary">{unpaid.length}</Badge>
              </h3>
              {unpaid.length === 0 ? (
                <p className="text-sm text-muted-foreground">Скинулись все.</p>
              ) : (
                <ul className="space-y-1">
                  {unpaid.map((account) => (
                    <PersonRow key={account.id} account={account} />
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      <Dialog
        open={receiptOf !== null}
        onOpenChange={(open) => {
          if (!open) setReceiptOf(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Чек об оплате</DialogTitle>
          </DialogHeader>
          {receiptOf ? (
            <img
              src={`${ENV.apiBaseUrl}/fund/contributions/${receiptOf.id}/receipt`}
              alt="Скриншот чека"
              className="max-h-[70vh] w-full rounded object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
