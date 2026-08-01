import { useMemo, useState } from 'react'
import { Check, Clock } from 'lucide-react'
import { Badge, Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui'
import { ENV } from '@/shared/config'
import { APP_TIME_ZONE } from '@/shared/lib'
import { AccountAvatar, type Account } from '@/entities/account'
import type { FundContribution } from '@/entities/fund'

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
  children?: React.ReactNode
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

export function FundStatus({
  members,
  contributions,
  amount,
}: {
  // Сотрудники своего ПССИ — берутся из общего useAccounts() на странице,
  // отдельный эндпоинт ростера не нужен.
  members: Account[]
  contributions: FundContribution[]
  amount: number | null
}) {
  const [receiptOf, setReceiptOf] = useState<FundContribution | null>(null)

  const byAccount = useMemo(
    () => new Map(contributions.map((row) => [row.accountId, row])),
    [contributions],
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

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Check className="size-4" />
          Скинулись
          <Badge variant="secondary">{paid.length}</Badge>
        </h2>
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
                  {amount === null ? '' : ` · ${amount} сом`}
                </span>
              </PersonRow>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Clock className="size-4" />
          Не скинулись
          <Badge variant="secondary">{unpaid.length}</Badge>
        </h2>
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
