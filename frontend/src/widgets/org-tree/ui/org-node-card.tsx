import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Loader2,
  RotateCw,
} from 'lucide-react'
import { AccountAvatar } from '@/entities/account'
import { cn } from '@/shared/lib'
import { Badge, Button, InstagramLink, Progress, Skeleton } from '@/shared/ui'
import { progressOf, type OrgNodeStatus } from '../model/status'
import type { OrgNodeContext, TaskCount } from '../model/types'

/**
 * Что карточке по умолчанию нужно знать про человека.
 *
 * Ровно подмножество узла оргструктуры с сервера, объявленное отдельно: ядро
 * дерева остаётся общим (`OrgTree<T>`), а карточка — та, что нужна этим трём
 * страницам. Контейнер связывает одно с другим свойством `cardOf`, и связь
 * видна в типах, а не держится на приведении.
 */
export interface OrgCardData {
  id: number
  fullName: string | null
  username: string | null
  position: string | null
  pssiName: string
  roleName: string | null
  hasAvatar: boolean
  updatedAt: string
  isActive: boolean
}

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
 * Справка по узлу — то, что не влезло в карточку.
 *
 * Живёт отдельно от карточки, потому что всплывает по наведению на весь узел, а
 * не на строку имени: цель в два пикселя высотой человек ловит мышью дольше,
 * чем читает саму подсказку.
 */
export function OrgNodeDetails({
  person,
  metrics,
  children,
}: {
  person: OrgCardData
  /** Свои задачи узла, если они вообще считаются. */
  metrics: TaskCount | null | undefined
  /** Дополнительные пары `<dt>` / `<dd>` от страницы. */
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const name = person.fullName ?? person.username ?? t('org.noName')

  return (
    <>
      <p className="text-sm font-medium">{name}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        <dt className="text-muted-foreground">{t('org.position')}</dt>
        <dd>{person.position ?? '—'}</dd>
        <dt className="text-muted-foreground">{t('org.subdivision')}</dt>
        <dd>{person.pssiName}</dd>
        {person.roleName ? (
          <>
            <dt className="text-muted-foreground">{t('org.role')}</dt>
            <dd>{person.roleName}</dd>
          </>
        ) : null}
        {person.username ? (
          <>
            <dt className="text-muted-foreground">{t('org.instagram')}</dt>
            <dd>
              <InstagramLink username={person.username} />
            </dd>
          </>
        ) : null}
        {metrics ? (
          <>
            <dt className="text-muted-foreground">{t('org.ownTasks')}</dt>
            <dd>
              {t('org.ratio', { done: metrics.done, total: metrics.total })}
            </dd>
          </>
        ) : null}
        {children}
      </dl>
    </>
  )
}

export function OrgNodeCard<T>({
  context,
  person,
  actionsSlot,
}: {
  context: OrgNodeContext<T>
  person: OrgCardData
  actionsSlot?: React.ReactNode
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
  const name = person.fullName ?? person.username ?? t('org.noName')

  return (
    <div
      className={cn(
        // Ширина фиксирована только на широком экране: колонки уровней должны
        // стоять ровно. На телефоне дерево — список с отступом, и там 256
        // пикселей на четвёртом уровне уехали бы за край.
        'flex w-full flex-col gap-2 rounded-xl bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md md:w-64',
        STATUS_RING[status],
        person.isActive ? '' : 'opacity-60',
      )}
    >
      <div className="flex items-center gap-2.5">
        <AccountAvatar
          account={{
            id: person.id,
            hasAvatar: person.hasAvatar,
            updatedAt: person.updatedAt,
            fullName: person.fullName,
            username: person.username,
          }}
          className="size-8 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {person.position ?? person.pssiName}
          </p>
        </div>
        {actionsSlot}

        {/* Число подчинённых — счётчик, а не кнопка: раскрывает узел нажатие
            по карточке целиком (`ui/org-tree-node.tsx`). Свёрнутый узел держит
            счётчик заметным — за ним спрятаны люди; у раскрытого они на
            экране, и счётчик уходит в контур. Состояние читалке сообщает
            `aria-expanded` на самом узле, поэтому здесь только число, а словами
            оно сказано для чтения с экрана: «3» на слух ничего не значит. */}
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
            aria-label={t('org.progressLabel', { name })}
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
