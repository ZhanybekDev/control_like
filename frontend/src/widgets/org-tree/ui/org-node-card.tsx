import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Loader2,
  RotateCw,
  UserRound,
} from 'lucide-react'
import { AccountAvatar } from '@/entities/account'
import { cn } from '@/shared/lib'
import {
  Badge,
  Button,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  InstagramLink,
  Progress,
  Skeleton,
} from '@/shared/ui'
import { progressOf, type OrgNodeStatus } from '../model/status'
import type {
  OrgCardData,
  OrgCardHolder,
  OrgNodeContext,
} from '../model/types'

export type { OrgCardData, OrgCardHolder } from '../model/types'

/**
 * Статус показан и обводкой, и значком.
 *
 * Двумя признаками, а не одним цветом: у восьми процентов мужчин нарушено
 * цветовосприятие, и красная рамка для них ничем не отличается от жёлтой.
 */
const STATUS_RING: Record<OrgNodeStatus, string> = {
  ok: 'ring-1 ring-border',
  warning: 'ring-2 ring-amber-500/70',
  danger: 'ring-2 ring-destructive/80',
  neutral: 'ring-1 ring-border',
}

const STATUS_BAR: Record<OrgNodeStatus, string> = {
  ok: 'bg-emerald-600 dark:bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-destructive',
  neutral: 'bg-muted-foreground/40',
}

function StatusIcon({ status }: { status: OrgNodeStatus }) {
  if (status === 'ok') {
    return (
      <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-500" />
    )
  }
  if (status === 'warning') {
    return <AlertTriangle className="size-4 shrink-0 text-amber-500" />
  }
  if (status === 'danger') {
    return <CircleAlert className="size-4 shrink-0 text-destructive" />
  }
  return null
}

/**
 * Справка о человеке — то, что не влезло в строку с именем.
 *
 * Всплывает по наведению на строку держателя и по приходу на неё фокуса.
 * Должность и подразделение узла здесь не повторяются — они на самой карточке;
 * подразделение человека показывается, только если он откомандирован и оно
 * не совпадает с подразделением должности. Задачи ядро сюда не пишет: у
 * дерева есть только цифры по должности, а справка — про человека; что из
 * них показать и как назвать, решает страница через `children`.
 */
export function OrgHolderDetails({
  holder,
  unit,
  children,
}: {
  holder: OrgCardHolder
  /** Подразделение должности — чтобы не повторять его, когда оно то же. */
  unit: string
  /** Дополнительные пары `<dt>` / `<dd>` от страницы. */
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const name = holder.fullName ?? holder.username ?? t('org.noName')

  return (
    <>
      <p className="text-sm font-medium">{name}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        {holder.pssiName !== unit ? (
          <>
            <dt className="text-muted-foreground">{t('org.secondedTo')}</dt>
            <dd>{holder.pssiName}</dd>
          </>
        ) : null}
        {holder.roleName ? (
          <>
            <dt className="text-muted-foreground">{t('org.role')}</dt>
            <dd>{holder.roleName}</dd>
          </>
        ) : null}
        {holder.username ? (
          <>
            <dt className="text-muted-foreground">{t('org.instagram')}</dt>
            <dd>
              <InstagramLink username={holder.username} />
            </dd>
          </>
        ) : null}
        {children}
      </dl>
    </>
  )
}

/**
 * Строка держателя: фото и имя, по наведению — справка.
 *
 * Кнопка, а не `div`: справка обязана открываться и с клавиатуры, а фокус
 * получает только то, что можно нажать. Нажатие само по себе ничего не
 * делает — это цель для наведения и для Tab, не действие.
 */
function HolderRow({
  holder,
  unit,
  extra,
}: {
  holder: OrgCardHolder
  unit: string
  extra?: React.ReactNode
}) {
  const { t } = useTranslation()
  const name = holder.fullName ?? holder.username ?? t('org.noName')

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring',
            holder.isActive ? '' : 'opacity-60',
          )}
        >
          <AccountAvatar
            account={{
              id: holder.id,
              hasAvatar: holder.hasAvatar,
              updatedAt: holder.updatedAt,
              fullName: holder.fullName,
              username: holder.username,
            }}
            className="size-6 shrink-0 text-[10px]"
          />
          <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
        </button>
      </HoverCardTrigger>
      <HoverCardContent align="start" side="top" className="space-y-1.5">
        <OrgHolderDetails holder={holder} unit={unit}>
          {extra}
        </OrgHolderDetails>
      </HoverCardContent>
    </HoverCard>
  )
}

export function OrgNodeCard<T>({
  context,
  position,
  actionsSlot,
  renderExtraDetails,
}: {
  context: OrgNodeContext<T>
  position: OrgCardData
  actionsSlot?: React.ReactNode
  /** Дополнительные строки справки о человеке — от страницы. */
  renderExtraDetails?: (
    context: OrgNodeContext<T>,
    holder: OrgCardHolder,
  ) => React.ReactNode
}) {
  const { t } = useTranslation()
  const {
    node,
    status,
    expanded,
    loading,
    loadError,
    hasChildren,
    childCount,
    retry,
  } = context
  const metrics = node.metrics
  const percent = progressOf(metrics)
  const vacant = position.holders.length === 0

  return (
    <div
      className={cn(
        // Ширина фиксирована только на широком экране: колонки уровней должны
        // стоять ровно. На телефоне дерево — список с отступом, и там 256
        // пикселей на четвёртом уровне уехали бы за край.
        'flex w-full flex-col gap-2 rounded-xl bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md md:w-64',
        STATUS_RING[status],
        // Вакансия — место без человека: контур пунктиром, чтобы читалась как
        // пустое, а не как ещё одна занятая должность.
        vacant ? 'border border-dashed border-muted-foreground/40' : '',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-tight">{position.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {position.pssiName}
          </p>
        </div>
        {actionsSlot}

        {/* Число подчинённых должностей — счётчик, а не кнопка: раскрывает
            узел нажатие по карточке целиком (`ui/org-tree-node.tsx`).
            Свёрнутый узел держит счётчик заметным — за ним спрятаны люди; у
            раскрытого они на экране, и счётчик уходит в контур. Состояние
            читалке сообщает `aria-expanded` на самом узле, поэтому здесь
            только число, а словами оно сказано для чтения с экрана: «3» на
            слух ничего не значит. */}
        {hasChildren && childCount !== null && !loading && !loadError ? (
          <Badge
            variant={expanded ? 'outline' : 'secondary'}
            // Одна цифра — кружок: ширина равна высоте, поля не нужны. Две и
            // больше — та же скруглённая форма, растянутая полями в овал.
            className={cn(
              'h-5 min-w-5 shrink-0 rounded-full tabular-nums',
              String(childCount).length > 1 ? 'px-1.5' : 'px-0',
            )}
          >
            <span aria-hidden>{childCount}</span>
            <span className="sr-only">
              {t('org.subordinates', { count: childCount })}
            </span>
          </Badge>
        ) : null}
      </div>

      {/* Держатели — списком: на должности бывает и трое. Пустой список —
          вакансия, и это сказано словами, а не пустотой: пустая карточка
          читалась бы как ошибка загрузки. */}
      {vacant ? (
        <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground italic">
          <UserRound className="size-4 shrink-0 opacity-60" aria-hidden />
          {t('org.vacant')}
        </p>
      ) : (
        <ul className="-mx-1 flex flex-col">
          {position.holders.map((holder) => (
            <li key={holder.id}>
              <HolderRow
                holder={holder}
                unit={position.pssiName}
                extra={renderExtraDetails?.(context, holder)}
              />
            </li>
          ))}
        </ul>
      )}

      {metrics && percent !== null ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
              <StatusIcon status={status} />
              {t('org.ratio', { done: metrics.done, total: metrics.total })}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {t('org.percent', { percent })}
            </span>
          </div>
          <Progress
            value={percent}
            indicatorClassName={STATUS_BAR[status]}
            aria-label={t('org.progressLabel', { name: position.title })}
          />
        </div>
      ) : null}

      {loading ? <Skeleton className="h-7 w-full" /> : null}

      {loadError ? (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={retry}
        >
          <RotateCw />
          {t('org.retry')}
        </Button>
      ) : null}

      {loading ? (
        <span className="sr-only" role="status">
          <Loader2 className="animate-spin" />
          {t('org.loading')}
        </span>
      ) : null}
    </div>
  )
}
