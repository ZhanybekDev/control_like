import type { ReactNode } from 'react'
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
  ResolvedAction,
  TaskCount,
} from '../model/types'
import { OrgNodeActions } from './org-node-actions'

export type { OrgCardData, OrgCardHolder } from '../model/types'

/**
 * Статус показан и рамкой, и значком.
 *
 * Двумя признаками, а не одним цветом: у восьми процентов мужчин нарушено
 * цветовосприятие, и красная рамка для них ничем не отличается от жёлтой.
 *
 * Рамка — та же, что у окна полотна: один пиксель цветом `--border` на фоне
 * страницы, без тени и заливки. Статус меняет ей только цвет.
 */
const STATUS_BORDER: Record<OrgNodeStatus, string> = {
  ok: 'border-border',
  warning: 'border-amber-500/70',
  danger: 'border-destructive/80',
  neutral: 'border-border',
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

function holderName(holder: OrgCardHolder, fallback: string): string {
  return holder.fullName ?? holder.username ?? fallback
}

/** Доля закрытого одной строкой: значок, цифры, полоса, процент. */
function TaskBar({
  metrics,
  status,
  label,
}: {
  metrics: TaskCount
  status: OrgNodeStatus
  /** Чьи это задачи — для полосы прогресса на слух. */
  label: string
}) {
  const { t } = useTranslation()
  const percent = progressOf(metrics)
  if (percent === null) return null

  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="inline-flex shrink-0 items-center gap-1 font-medium tabular-nums">
        <StatusIcon status={status} />
        {t('org.ratio', { done: metrics.done, total: metrics.total })}
      </span>
      <Progress
        value={percent}
        className="flex-1"
        indicatorClassName={STATUS_BAR[status]}
        aria-label={t('org.progressLabel', { name: label })}
      />
      <span className="w-9 shrink-0 text-right text-muted-foreground tabular-nums">
        {t('org.percent', { percent })}
      </span>
    </div>
  )
}

/**
 * Число подчинённых должностей — счётчик, а не кнопка: раскрывает узел
 * нажатие по карточке целиком (`ui/org-tree-node.tsx`). Свёрнутый узел держит
 * счётчик заметным — за ним спрятаны люди; у раскрытого они на экране, и
 * счётчик уходит в контур. Состояние читалке сообщает `aria-expanded` на
 * самом узле, поэтому здесь только число, а словами оно сказано для чтения с
 * экрана: «3» на слух ничего не значит.
 */
function ChildCountBadge<T>({ context }: { context: OrgNodeContext<T> }) {
  const { t } = useTranslation()
  const { expanded, loading, loadError, hasChildren, childCount } = context
  if (!hasChildren || childCount === null || loading || loadError) return null

  return (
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
  )
}

/**
 * Справка о человеке — то, что не влезло в карточку.
 *
 * Всплывает по наведению на карточку и по приходу на неё фокуса. Должность и
 * подразделение здесь целиком — на карточке они обрезаны по ширине, — а
 * подразделение человека отдельно, только если он откомандирован и оно не
 * совпадает с подразделением должности.
 */
export function OrgHolderDetails({
  holder,
  title,
  unit,
  children,
}: {
  holder: OrgCardHolder
  /** Название должности. */
  title: string
  /** Подразделение должности. */
  unit: string
  /** Дополнительные пары `<dt>` / `<dd>` от страницы. */
  children?: ReactNode
}) {
  const { t } = useTranslation()

  return (
    <>
      <p className="text-sm font-medium">
        {holderName(holder, t('org.noName'))}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        <dt className="text-muted-foreground">{t('org.position')}</dt>
        <dd>{title}</dd>
        <dt className="text-muted-foreground">{t('org.subdivision')}</dt>
        <dd>{unit}</dd>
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
        {/* «0 из 0» — не сведения, а пустая строка: задач не было, и
            говорить не о чем. Строка появляется, когда есть что считать. */}
        {holder.metrics && holder.metrics.total > 0 ? (
          <>
            <dt className="text-muted-foreground">{t('org.ownTasks')}</dt>
            <dd>
              {t('org.ratio', {
                done: holder.metrics.done,
                total: holder.metrics.total,
              })}
            </dd>
          </>
        ) : null}
        {children}
      </dl>
    </>
  )
}

/**
 * Строка человека: фото, имя, своё меню; по наведению — справка.
 *
 * `tabIndex={-1}`: в обход Tab строка не попадает — по дереву ходят
 * стрелками, а Tab из него выходит, — но касание и нажатие фокус ей дают, и
 * справка открывается. На телефоне наведения нет, и это единственный путь к
 * ней.
 */
function HolderRow({
  holder,
  position,
  metrics,
  status,
  actions,
  extra,
}: {
  holder: OrgCardHolder
  position: OrgCardData
  /** Задачи самого человека — строкой под именем; без них строка короче. */
  metrics: TaskCount | null | undefined
  status: OrgNodeStatus
  actions: ReactNode
  extra: ReactNode
}) {
  const { t } = useTranslation()
  const name = holderName(holder, t('org.noName'))

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <div
          tabIndex={-1}
          className={cn(
            'flex flex-col gap-1 rounded-lg px-1.5 py-1 outline-none transition-colors hover:bg-muted/60',
            holder.isActive ? '' : 'opacity-60',
          )}
        >
          <div className="flex items-center gap-2">
            <AccountAvatar
              account={{
                id: holder.id,
                hasAvatar: holder.hasAvatar,
                updatedAt: holder.updatedAt,
                fullName: holder.fullName,
                username: holder.username,
              }}
              className="size-7 shrink-0 text-[11px]"
            />
            <p className="min-w-0 flex-1 truncate text-sm font-medium">{name}</p>
            {actions}
          </div>
          {metrics ? (
            <TaskBar metrics={metrics} status={status} label={name} />
          ) : null}
        </div>
      </HoverCardTrigger>
      <HoverCardContent align="start" side="top" className="space-y-1.5">
        <OrgHolderDetails
          holder={holder}
          title={position.title}
          unit={position.pssiName}
        >
          {extra}
        </OrgHolderDetails>
      </HoverCardContent>
    </HoverCard>
  )
}

/**
 * Узел дерева — должность, строки в нём — люди на ней.
 *
 * Рамка с подписью на верхней кромке, как у `fieldset` с `legend`: слева
 * название должности, справа подразделение и счётчик подчинённых должностей.
 * Внутри — по строке на человека, у каждой своё фото, имя, меню и справка;
 * никого — строка «Вакантно» пунктиром. Цифры направления — в подвале, одной
 * строкой на всех: задачи людей на должности и всех должностей под ней. На
 * должности с несколькими людьми у каждого под именем ещё и свои.
 *
 * Не настоящий `fieldset`: он для полей формы, а это узел дерева с ролью
 * `treeitem`. Похожесть — только в вёрстке.
 *
 * Меню — на каждой строке своё: пункты с `holderId` попадают к своему
 * человеку, без него — ко всем (это действия над должностью).
 */
export function OrgNodeCard<T>({
  context,
  position,
  renderActions,
  renderExtraDetails,
}: {
  context: OrgNodeContext<T>
  position: OrgCardData
  /** Свой блок действий вместо меню по умолчанию — по одному на строку. */
  renderActions?: (
    context: OrgNodeContext<T>,
    holder: OrgCardHolder | null,
  ) => ReactNode
  /** Дополнительные строки справки о человеке — от страницы. */
  renderExtraDetails?: (
    context: OrgNodeContext<T>,
    holder: OrgCardHolder,
  ) => ReactNode
}) {
  const { t } = useTranslation()
  const { node, status, loading, loadError, retry, rate } = context
  const holders = position.holders
  const vacant = holders.length === 0
  const shared = holders.length > 1

  const actionsFor = (holder: OrgCardHolder | null): ReactNode => {
    if (renderActions) return renderActions(context, holder)
    const own = context.actions.filter(
      (action: ResolvedAction) =>
        action.holderId === null ||
        (holder !== null && action.holderId === holder.id),
    )
    const label =
      holder === null ? position.title : holderName(holder, t('org.noName'))
    return <OrgNodeActions actions={own} label={label} />
  }

  return (
    // Ширина фиксирована только на широком экране: колонки уровней должны
    // стоять ровно. На телефоне дерево — список с отступом, и там 416
    // пикселей на четвёртом уровне уехали бы за край.
    //
    // Место под подпись, которая наполовину выходит за кромку, — ОТСТУП, а не
    // поле: поле схлопнулось бы наружу обёртки узла, и раскладка мерила бы
    // карточку без него, а ветка стояла бы на 8 px ниже, чем она думает, —
    // линии связей приходили бы мимо середин.
    <div className="w-full pt-2 md:w-104">
      <div
        className={cn(
          // Фон — как у страницы, а не отдельный цвет карточки: рамка тогда
          // единственная граница узла, ровно как у окна полотна вокруг.
          'relative flex w-full flex-col gap-1 rounded-xl border bg-background px-2 pt-3 pb-2',
          STATUS_BORDER[status],
          vacant && 'border-dashed border-muted-foreground/40',
        )}
      >
        {/* Подпись на кромке: фон закрывает под ней линию рамки. Слева
            название, справа подразделение и счётчик; названию отдан остаток
            ширины, подразделение режется первым — его подсказывает и ветка. */}
        <div className="pointer-events-none absolute inset-x-2 -top-2 flex items-center justify-between gap-2 leading-4">
          <span className="min-w-0 truncate rounded-sm bg-background px-1.5 text-xs font-medium">
            {position.title}
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-sm bg-background px-1">
            <span className="max-w-44 truncate text-[11px] text-muted-foreground">
              {position.pssiName}
            </span>
            <span className="pointer-events-auto">
              <ChildCountBadge context={context} />
            </span>
          </span>
        </div>

        {vacant ? (
          <div className="flex items-center gap-2 rounded-lg px-1.5 py-1">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <UserRound className="size-4" aria-hidden />
            </span>
            <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground italic">
              {t('org.vacant')}
            </p>
            {actionsFor(null)}
          </div>
        ) : (
          holders.map((holder) => (
            <HolderRow
              key={holder.id}
              holder={holder}
              position={position}
              metrics={shared ? holder.metrics : undefined}
              status={shared ? rate(holder.metrics) : status}
              actions={actionsFor(holder)}
              extra={renderExtraDetails?.(context, holder)}
            />
          ))
        )}

        {/* На должности с несколькими людьми подвал отчёркнут: иначе третья
            полоса подряд читалась бы как ещё чья-то, а не как итог. */}
        {node.metrics ? (
          <div
            className={cn(
              'px-1.5 pt-0.5',
              shared && 'mt-0.5 border-t border-border/60 pt-1.5',
            )}
          >
            <TaskBar
              metrics={node.metrics}
              status={status}
              label={position.title}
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
    </div>
  )
}
