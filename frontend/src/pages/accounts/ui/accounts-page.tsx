import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/shared/ui'
import { useAccounts, type Account } from '@/entities/account'
import { AddAccountDialog } from '@/features/add-account'
import { AccountsTable } from '@/widgets/accounts-table'

export function AccountsPage() {
  const { data: accounts } = useAccounts()

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Аккаунты</h1>
        <p className="text-muted-foreground">Инстаграм-логины, которые будем проверять на лайк под постом.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            Список
            <Badge variant="secondary" className="font-normal">
              {accounts?.length ?? 0}
            </Badge>
          </CardTitle>
          <CardAction className="flex flex-wrap items-center gap-2">
            <CopyNonSubscribersButton accounts={accounts ?? []} />
            <AddAccountDialog />
          </CardAction>
        </CardHeader>
        <CardContent>
          <AccountsTable />
        </CardContent>
      </Card>
    </section>
  )
}

const COPY_FEEDBACK_MS = 2000

// Mirrors the backend subscription target (subscription.target_username).
const SUBSCRIPTION_TARGET = 'ssi.gp.kg'
const SUBSCRIBE_GREETING = 'Доброго дня, коллеги'
const SUBSCRIBE_REQUEST = `Просьба подписаться на наш аккаунт @${SUBSCRIPTION_TARGET}:`

// Ready-to-send reminder for the confirmed non-subscribers, as a numbered ФИО
// list. Only active accounts checked as "not subscribed" and having a ФИО are
// included — "не проверено" accounts can't be accused, nameless ones are skipped.
function formatSubscribeReminder(names: string[]): string {
  const list = names.map((name, index) => `${index + 1}) ${name}`).join('\n')
  return `${SUBSCRIBE_GREETING}\n\n${SUBSCRIBE_REQUEST}\n${list}`
}

function CopyNonSubscribersButton({ accounts }: { accounts: Account[] }) {
  const [copied, setCopied] = useState(false)

  const nonSubscribers = accounts.filter(
    (account) => account.isActive && account.isSubscribed === false,
  )
  const named = nonSubscribers
    .filter((account) => account.fullName?.trim())
    .map((account) => account.fullName!.trim())
  const skippedCount = nonSubscribers.length - named.length

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [copied])

  function onCopy() {
    void navigator.clipboard?.writeText(formatSubscribeReminder(named)).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        size="sm"
        onClick={onCopy}
        disabled={named.length === 0}
      >
        {copied ? <Check className="text-emerald-500" /> : <Copy />}
        {copied ? 'Скопировано' : `Скопировать не подписанных (${named.length})`}
      </Button>
      {skippedCount > 0 ? (
        <p className="text-xs text-muted-foreground">
          {skippedCount} без ФИО — не вошли в список.
        </p>
      ) : null}
    </div>
  )
}
