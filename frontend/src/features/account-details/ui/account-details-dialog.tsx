import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, HelpCircle, Loader2, X } from 'lucide-react'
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
} from '@/shared/lib'
import { cabinetLabel, useCabinets } from '@/entities/cabinet'
import { useHasPermission } from '@/entities/session'
import { ViewAccountPassword } from '@/entities/account-password'
import { ResetAccountPasswordButton } from '@/features/reset-account-password'
import {
  AccountAvatar,
  isSeconded,
  SecondmentDetails,
  type Account,
  type DirectoryEntry,
} from '@/entities/account'
import { useNameLabels } from '@/entities/config-option'
import type { OrgPersonCard } from '@/entities/org'
import { requestFailureText } from '@/shared/api'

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

function OrgUnitsRow({ units }: { units: readonly string[] }) {
  const { t } = useTranslation()
  return (
    <Row label={t('accounts.details.orgUnits')}>
      {units.length > 0 ? units.join(', ') : '—'}
    </Row>
  )
}

/**
 * Откуда пришла карточка — говорит вызывающий, а не догадка по ключам ответа:
 * появись в справочнике должность, календарь и лента дней рождения иначе молча
 * начали бы рисовать строки оргструктуры.
 */
type AccountDetailsSource =
  | {
      /** Календарь, лента дней рождения, таблица пользователей. */
      source?: 'directory'
      account: Account | DirectoryEntry | null
    }
  | {
      /** Оргструктура: публичная карточка или, по `accounts.view`, полная. */
      source: 'org'
      account: Account | OrgPersonCard | null
      /** Уже локализованные названия блоков; `undefined` — ещё не пришли. */
      orgUnits: readonly string[] | undefined
    }

type AccountDetailsDialogProps = AccountDetailsSource & {
  open: boolean
  onOpenChange: (open: boolean) => void
  loading?: boolean
  error?: Error | null
}

/**
 * Карточка коллеги. Публичная и полная формы, и решает не эта страница, а право.
 *
 * Без `accounts.view` — только то, что сотруднику можно знать о сотруднике.
 * Публичных форм две, по источнику: справочник (`DirectoryEntry` — лента дней
 * рождения и календарь: имя, фото, день рождения, Instagram) и карточка из
 * оргструктуры (`OrgPersonCard` — ещё должность, подразделение и место
 * командировки на сегодня). Телефон и Telegram сюда не попадают, и не
 * «скрываются в разметке», а физически не приходят: в обоих ответах сервера
 * этих полей нет вовсе. Прятать их только здесь было бы обманом — данные всё
 * равно лежали бы в браузере.
 *
 * Форму выбирает `source`: только `'org'` добавляет строки оргструктуры и
 * «Блоки» (в обеих формах). `loading` и `error` — для окна, которое
 * открывается раньше, чем пришла карточка.
 *
 * Служебная часть — пароль для входа, статус, подписка и даты — отделена ещё
 * раз, уже по `accounts.manage`. Право просмотра есть и у заместителя
 * директора, право управления — только у администратора.
 */
export function AccountDetailsDialog(props: AccountDetailsDialogProps) {
  const { account, open, onOpenChange, loading = false, error = null } = props
  const orgUnits = props.source === 'org' ? props.orgUnits : undefined
  const { t } = useTranslation()
  const names = useNameLabels()
  const [passwordRevision, setPasswordRevision] = useState(0)
  const canSeeEverything = useHasPermission('accounts.view')
  // Служебные поля — только тому, кто ведёт учёт. См. комментарий выше.
  const canManage = useHasPermission('accounts.manage')
  const full = canSeeEverything && account !== null && 'phone' in account
      ? (account as Account)
      : null
  const sub = full ? SUBSCRIPTION[subscriptionKey(full.isSubscribed)] : null
  const SubIcon = sub?.icon
  const orgCard =
    props.source === 'org' && props.account !== null && !('phone' in props.account)
      ? props.account
      : null
  const cabinets = useCabinets()
  const cabinet = full
    ? cabinets.data?.find((item) => item.id === full.cabinetId)
    : undefined
  const displayName =
    account?.fullName ||
    (account?.username ? `@${account.username}` : t('accounts.details.colleague'))
  const accountHandle = account?.username
    ? `@${account.username}`
    : t('accounts.details.colleague')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {account === null ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('fields.user')}</DialogTitle>
              <DialogDescription>{t('accounts.details.colleague')}</DialogDescription>
            </DialogHeader>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {requestFailureText(error, t)}
              </p>
            ) : loading ? (
              <div
                role="status"
                aria-label={t('common.loading')}
                className="flex justify-center py-8"
              >
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            ) : null}
          </>
        ) : (
          <DialogHeader className="flex-row items-center gap-4 pr-8 text-left">
            <AccountAvatar
              account={account}
              className="size-24 shrink-0 text-2xl shadow-md ring-4 ring-primary/15"
              zoomable
            />
            <div className="min-w-0 space-y-1">
              <DialogTitle className="text-lg leading-tight">
                {displayName}
              </DialogTitle>
              <DialogDescription className="break-all">
                {accountHandle}
              </DialogDescription>
            </div>
          </DialogHeader>
        )}

        {account !== null && full === null ? (
          <div className="space-y-4">
            <dl className="divide-y divide-border/60">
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
              {orgCard ? (
                <>
                  <Row label={t('fields.pssiName')}>
                    {names.subdivision(orgCard.pssiName)}
                  </Row>
                  {orgCard.secondedTo !== null ? (
                    <Row label={t('secondment.secondedTo')}>
                      {names.subdivision(orgCard.secondedTo)}
                    </Row>
                  ) : null}
                  <Row label={t('fields.position')}>
                    {(orgCard.position && names.position(orgCard.position)) || '—'}
                  </Row>
                </>
              ) : null}
              {orgUnits ? <OrgUnitsRow units={orgUnits} /> : null}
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
            <Row label="Instagram">
              @{full.username}
              {full.showsInstagram === false ? (
                // Администратор видит логин всегда — он ключ входа. Но знать,
                // что коллегам его не показывают, тоже нужно.
                <span className="ml-2 text-xs text-muted-foreground">
                  {t('accounts.details.hiddenFromColleagues')}
                </span>
              ) : null}
            </Row>
            <Row label={t('fields.pssiName')}>{(full.pssiName && names.subdivision(full.pssiName)) || '—'}</Row>
            {isSeconded(full) ? (
              <Row label={t('secondment.secondedTo')}>
                <SecondmentDetails account={full} subdivisionLabel={names.subdivision} />
              </Row>
            ) : null}
            <Row label={t('fields.position')}>{(full.position && names.position(full.position)) || '—'}</Row>
            {orgUnits ? <OrgUnitsRow units={orgUnits} /> : null}
            <Row label={t('cabinets.field')}>
              {cabinet
                ? cabinetLabel(t, cabinet)
                : t('cabinets.none')}
            </Row>
            {canManage ? (
              <Row label={t('register.passwordLabel')}>
                <div className="space-y-2">
                  <ViewAccountPassword key={`${full.id}:${passwordRevision}`} kind="account" id={full.id} />
                  <ResetAccountPasswordButton
                    onSuccess={() => setPasswordRevision((revision) => revision + 1)}
                    accountId={full.id}
                    displayName={full.fullName || `@${full.username}`}
                  />
                </div>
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
                        {t('accounts.details.checkedAt', {
                          date: formatDateTime(full.subscriptionCheckedAt),
                        })}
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
