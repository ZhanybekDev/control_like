import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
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
import { cabinetLabel, useCabinets } from '@/entities/cabinet'
import { useHasPermission } from '@/entities/session'
import { ViewAccountPassword } from '@/entities/account-password'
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
    // Ключ перевода, а не подпись: таблица объявлена вне компонента, где `t()`
    // ещё нет.
    labelKey: 'accounts.details.subscribed',
    icon: Check,
    className: 'text-foreground',
  },
  no: {
    labelKey: 'accounts.details.notSubscribed',
    icon: X,
    className: 'text-destructive',
  },
  unknown: {
    labelKey: 'accounts.details.notChecked',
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
  const { t } = useTranslation()
  const canSeeEverything = useHasPermission('accounts.view')
  // Служебные поля — только тому, кто ведёт учёт. См. комментарий выше.
  const canManage = useHasPermission('accounts.manage')
  const full = canSeeEverything && account !== null && 'phone' in account
      ? (account as Account)
      : null
  const sub = full ? SUBSCRIPTION[subscriptionKey(full.isSubscribed)] : null
  const SubIcon = sub?.icon
  const cabinets = useCabinets()
  const cabinet = full
    ? cabinets.data?.find((item) => item.id === full.cabinetId)
    : undefined

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {account === null
              ? t('fields.user')
              : account.username !== null
                ? `@${account.username}`
                : account.fullName || t('accounts.details.colleague')}
          </DialogTitle>
          <DialogDescription>
            {full ? t('accounts.details.subtitle') : t('accounts.details.colleague')}
          </DialogDescription>
        </DialogHeader>

        {account !== null && full === null ? (
          <div className="space-y-4">
            <div className="flex justify-center">
              <AccountAvatar
                account={account}
                className="size-24 text-2xl"
                zoomable
              />
            </div>
            <dl className="divide-y divide-border/60">
              <Row label={t('fields.fio')}>{account.fullName || '—'}</Row>
              <Row label="Instagram">
                {account.username !== null ? (
                  `@${account.username}`
                ) : (
                  // Не прочерк: прочерк читался бы как «у человека нет
                  // Instagram», а он есть — просто не показан.
                  <span className="text-muted-foreground">
                    {t('accounts.details.instagramHidden')}
                  </span>
                )}
              </Row>
              <Row label={t('fields.birthDate')}>
                <span className="tabular-nums">
                  {account.birthDate ? formatBirthDate(account.birthDate) : '—'}
                </span>
              </Row>
            </dl>
          </div>
        ) : null}

        {full ? (
          <dl className="divide-y divide-border/60">
            <Row label={t('fields.fio')}>{full.fullName || '—'}</Row>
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
            <Row label={t('fields.pssiName')}>{full.pssiName || '—'}</Row>
            {isSeconded(full) ? (
              <Row label={t('secondment.secondedTo')}>
                {full.secondedTo}
                {full.secondedUntil
                  ? t('secondment.untilSuffix', {
                      date: formatBirthDate(full.secondedUntil),
                    })
                  : t('secondment.noEndSuffix')}
              </Row>
            ) : null}
            <Row label={t('fields.position')}>{full.position || '—'}</Row>
            <Row label={t('cabinets.field')}>
              {cabinet
                ? cabinetLabel(t, cabinet)
                : t('cabinets.none')}
            </Row>
            {canManage ? (
              <Row label={t('fields.pin')}>
                <span className="tabular-nums">
                  {full.pin ? formatPinForDisplay(full.pin) : '—'}
                </span>
              </Row>
            ) : null}
            {canManage ? (
              <Row label="Пароль для входа">
                <ViewAccountPassword key={full.id} kind="account" id={full.id} />
              </Row>
            ) : null}
            <Row label={t('fields.birthDate')}>
              <span className="tabular-nums">
                {full.birthDate ? formatBirthDate(full.birthDate) : '—'}
              </span>
            </Row>
            <Row label={t('fields.phone')}>
              <WhatsappLink phone={full.phone} />
            </Row>
            {/* Привязан — значит есть чат, куда бот может написать. @username в
                Telegram необязателен, и у привязанного сотрудника его часто нет:
                показывай мы только хэндл, «—» читалось бы как «бот не дойдёт». */}
            <Row label="Telegram">
              {full.telegramUsername
                ? `@${full.telegramUsername}`
                : full.telegramChatId
                  ? t('profile.telegramLinked')
                  : '—'}
            </Row>
            {canManage ? (
              <>
                <Row label={t('fields.status')}>
                  <Badge
                    variant={full.isActive ? 'secondary' : 'outline'}
                    className="font-normal"
                  >
                    {full.isActive
                      ? t('accounts.details.active')
                      : t('accounts.details.disabled')}
                  </Badge>
                </Row>
                <Row label={t('fields.subscription')}>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {sub && SubIcon ? (
                      <Badge
                        variant={full.isSubscribed ? 'secondary' : 'outline'}
                        className={cn('font-normal', sub.className)}
                      >
                        <SubIcon />
                        {t(sub.labelKey)}
                      </Badge>
                    ) : null}
                    {full.subscriptionCheckedAt ? (
                      <span className="text-xs text-muted-foreground">
                        проверено {formatDateTime(full.subscriptionCheckedAt)}
                      </span>
                    ) : null}
                  </span>
                </Row>
                <Row label={t('fields.addedAt')}>{formatDateTime(full.createdAt)}</Row>
                <Row label={t('fields.updatedAt')}>{formatDateTime(full.updatedAt)}</Row>
              </>
            ) : null}
          </dl>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
