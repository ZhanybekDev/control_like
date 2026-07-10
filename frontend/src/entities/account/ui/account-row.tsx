import type { Account } from '../model/types'

export function AccountIdentity({ account }: { account: Account }) {
  return (
    <div className="flex flex-col">
      <span className="font-medium">@{account.username}</span>
      {account.fullName ? (
        <span className="text-sm text-muted-foreground">{account.fullName}</span>
      ) : null}
      {account.telegramUsername ? (
        <span className="text-sm text-muted-foreground">
          TG @{account.telegramUsername}
        </span>
      ) : null}
      <span className="text-sm text-muted-foreground tabular-nums">
        {account.phone}
      </span>
    </div>
  )
}
