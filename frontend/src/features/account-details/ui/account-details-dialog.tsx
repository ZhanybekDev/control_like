import type { ReactNode } from 'react'
import { Check, HelpCircle, X } from 'lucide-react'
import {
  Badge,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  WhatsappLink,
} from '@/shared/ui'
import {
  APP_TIME_ZONE,
  cn,
  formatBirthDate,
  formatPinForDisplay,
} from '@/shared/lib'
import { useHasPermission } from '@/entities/session'
import {
  AccountAvatar,
  isSeconded,
  type Account,
  type DirectoryEntry,
} from '@/entities/account'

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

/**
 * Карточка коллеги. Две формы, и решает не эта страница, а право.
 *
 * Без `accounts.view` — только то, что сотруднику можно знать о сотруднике:
 * имя, фото, день рождения, Instagram. ПИН, телефон, Telegram и должность сюда
 * не попадают, и не «скрываются в разметке», а физически не приходят: лента и
 * календарь тянут `GET /accounts/directory`, где этих полей нет вовсе. Прятать
 * их только здесь было бы обманом — данные всё равно лежали бы в браузере.
 *
 * Служебная часть — ПИН, статус, подписка и даты — отделена ещё раз, уже по
 * `accounts.manage`. ПИН это ключ входа, а не справочная строка: увидеть чужой
 * значит суметь войти под ним, пока пароль у человека общий. Право просмотра
 * есть и у заместителя директора, право управления — только у администратора.
 */
export function AccountDetailsDialog({
  account,
  open,
  onOpenChange,
}: {
  account: Account | DirectoryEntry | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const canSeeEverything = useHasPermission('accounts.view')
  // Служебные поля — только тому, кто ведёт учёт. См. комментарий выше.
  const canManage = useHasPermission('accounts.manage')
  const full = canSeeEverything && account !== null && 'phone' in account
      ? (account as Account)
      : null
  const sub = full ? SUBSCRIPTION[subscriptionKey(full.isSubscribed)] : null
  const SubIcon = sub?.icon

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {account === null
              ? 'Пользователь'
              : account.username !== null
                ? `@${account.username}`
                : account.fullName || 'Коллега'}
          </DialogTitle>
          <DialogDescription>
            {full ? 'Полная информация о пользователе.' : 'Коллега'}
          </DialogDescription>
        </DialogHeader>

        {account !== null && full === null ? (
          <div className="space-y-4">
            <div className="flex justify-center">
              <AccountAvatar account={account} className="size-24 text-2xl" />
            </div>
            <dl className="divide-y divide-border/60">
              <Row label="ФИО">{account.fullName || '—'}</Row>
              <Row label="Instagram">
                {account.username !== null ? (
                  `@${account.username}`
                ) : (
                  // Не прочерк: прочерк читался бы как «у человека нет
                  // Instagram», а он есть — просто не показан.
                  <span className="text-muted-foreground">
                    Сотрудник скрыл свой логин
                  </span>
                )}
              </Row>
              <Row label="Дата рождения">
                <span className="tabular-nums">
                  {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
                </span>
              </Row>
            </dl>
          </div>
        ) : null}

        {full ? (
          <dl className="divide-y divide-border/60">
            <Row label="ФИО">{full.fullName || '—'}</Row>
            <Row label="Instagram">
              @{full.username}
              {full.showsInstagram === false ? (
                // Администратор видит логин всегда — он ключ входа. Но знать,
                // что коллегам его не показывают, тоже нужно.
                <span className="ml-2 text-xs text-muted-foreground">
                  скрыт от коллег
                </span>
              ) : null}
            </Row>
            <Row label="Название ПССИ">{full.pssiName || '—'}</Row>
            {isSeconded(full) ? (
              <Row label="Откомандирован">
                {full.secondedTo}
                {full.secondedUntil
                  ? ` — до ${formatBirthDate(full.secondedUntil)}`
                  : ' — срок не назначен'}
              </Row>
            ) : null}
            <Row label="Должность">{full.position || '—'}</Row>
            {canManage ? (
              <Row label="ПИН">
                <span className="tabular-nums">
                  {full.pin ? formatPinForDisplay(full.pin) : '—'}
                </span>
              </Row>
            ) : null}
            <Row label="Дата рождения">
              <span className="tabular-nums">
                {full.birthDate ? formatBirthDate(full.birthDate) : '—'}
              </span>
            </Row>
            <Row label="Телефон">
              <WhatsappLink phone={full.phone} />
            </Row>
            {/* Привязан — значит есть чат, куда бот может написать. @username в
                Telegram необязателен, и у привязанного сотрудника его часто нет:
                показывай мы только хэндл, «—» читалось бы как «бот не дойдёт». */}
            <Row label="Telegram">
              {full.telegramUsername
                ? `@${full.telegramUsername}`
                : full.telegramChatId
                  ? 'Привязан'
                  : '—'}
            </Row>
            {canManage ? (
              <>
                <Row label="Статус">
                  <Badge
                    variant={full.isActive ? 'secondary' : 'outline'}
                    className="font-normal"
                  >
                    {full.isActive ? 'Активен' : 'Выключен'}
                  </Badge>
                </Row>
                <Row label="Подписка">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {sub && SubIcon ? (
                      <Badge
                        variant={full.isSubscribed ? 'secondary' : 'outline'}
                        className={cn('font-normal', sub.className)}
                      >
                        <SubIcon />
                        {sub.label}
                      </Badge>
                    ) : null}
                    {full.subscriptionCheckedAt ? (
                      <span className="text-xs text-muted-foreground">
                        проверено {formatDateTime(full.subscriptionCheckedAt)}
                      </span>
                    ) : null}
                  </span>
                </Row>
                <Row label="Добавлен">{formatDateTime(full.createdAt)}</Row>
                <Row label="Обновлён">{formatDateTime(full.updatedAt)}</Row>
              </>
            ) : null}
          </dl>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
