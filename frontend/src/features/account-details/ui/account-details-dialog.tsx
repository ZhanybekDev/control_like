import type { ReactNode } from 'react'
import { Check, HelpCircle, X } from 'lucide-react'
import {
  Badge,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'
import { APP_TIME_ZONE, cn, formatBirthDate } from '@/shared/lib'
import type { Account } from '@/entities/account'

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const SUBSCRIPTION = {
  yes: {
    label: 'Подписан',
    icon: Check,
    className: 'text-foreground',
  },
  no: { label: 'Не подписан', icon: X, className: 'text-destructive' },
  unknown: {
    label: 'Не проверено',
    icon: HelpCircle,
    className: 'text-muted-foreground',
  },
} as const

function subscriptionKey(isSubscribed: boolean | null): keyof typeof SUBSCRIPTION {
  if (isSubscribed === true) return 'yes'
  if (isSubscribed === false) return 'no'
  return 'unknown'
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  )
}

// Read-only "full information" panel for one account, opened by clicking the row.
export function AccountDetailsDialog({
  account,
  open,
  onOpenChange,
}: {
  account: Account | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const sub = account ? SUBSCRIPTION[subscriptionKey(account.isSubscribed)] : null
  const SubIcon = sub?.icon

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? `@${account.username}` : 'Пользователь'}</DialogTitle>
          <DialogDescription>Полная информация о пользователе.</DialogDescription>
        </DialogHeader>

        {account ? (
          <dl className="divide-y divide-border/60">
            <Row label="ФИО">{account.fullName || '—'}</Row>
            <Row label="Instagram">@{account.username}</Row>
            <Row label="Название ПССИ">{account.pssiName || '—'}</Row>
            <Row label="Должность">{account.position || '—'}</Row>
            <Row label="ПИН">
              <span className="tabular-nums">{account.pin || '—'}</span>
            </Row>
            <Row label="Дата рождения">
              <span className="tabular-nums">
                {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
              </span>
            </Row>
            <Row label="Телефон">
              <span className="tabular-nums">{account.phone}</span>
            </Row>
            {/* Привязан — значит есть чат, куда бот может написать. @username в
                Telegram необязателен, и у привязанного сотрудника его часто нет:
                показывай мы только хэндл, «—» читалось бы как «бот не дойдёт». */}
            <Row label="Telegram">
              {account.telegramUsername
                ? `@${account.telegramUsername}`
                : account.telegramChatId
                  ? 'Привязан'
                  : '—'}
            </Row>
            <Row label="Статус">
              <Badge
                variant={account.isActive ? 'secondary' : 'outline'}
                className="font-normal"
              >
                {account.isActive ? 'Активен' : 'Выключен'}
              </Badge>
            </Row>
            <Row label="Подписка">
              <span className="flex flex-wrap items-center gap-1.5">
                {sub && SubIcon ? (
                  <Badge
                    variant={account.isSubscribed ? 'secondary' : 'outline'}
                    className={cn('font-normal', sub.className)}
                  >
                    <SubIcon />
                    {sub.label}
                  </Badge>
                ) : null}
                {account.subscriptionCheckedAt ? (
                  <span className="text-xs text-muted-foreground">
                    проверено {formatDateTime(account.subscriptionCheckedAt)}
                  </span>
                ) : null}
              </span>
            </Row>
            <Row label="Добавлен">{formatDateTime(account.createdAt)}</Row>
            <Row label="Обновлён">{formatDateTime(account.updatedAt)}</Row>
          </dl>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
