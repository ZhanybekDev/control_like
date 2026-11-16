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
  homeUnit,
  children,
}: {
  holder: OrgCardHolder
  /** Название должности. */
  title: string
  /** Подразделение должности. */
  unit: string
  homeUnit?: string
  /** Дополнительные пары `<dt>` / `<dd>` от страницы. */
  children?: ReactNode
}) {
  const { t } = useTranslation()

  return (
    <>
      <p className="text-sm font-medium">
        {holderName(holder, t('org.noName'))}
        {holder.isActive ? null : (
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {t('org.inactive')}
          </span>
        )}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        <dt className="text-muted-foreground">{t('org.position')}</dt>
        <dd>{title}</dd>
        <dt className="text-muted-foreground">{t('org.subdivision')}</dt>
        <dd>{unit}</dd>
        {homeUnit ? (
          <>
            <dt className="text-muted-foreground">
              {t('org.homeSubdivision')}
            </dt>
            <dd>{homeUnit}</dd>
          </>
        ) : null}
        {(
          holder.secondedTo !== undefined
            ? holder.secondedTo !== null && holder.secondedTo !== unit
            : holder.pssiName !== unit
        ) ? (
          <>
            <dt className="text-muted-foreground">{t('org.secondedTo')}</dt>
            <dd>{holder.secondedTo ?? holder.pssiName}</dd>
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
 * Строка человека: фото, имя, меню; по наведению — справка.
 *
 * `tabIndex={-1}`: в обход Tab строка не попадает — по дереву ходят
 * стрелками, а Tab из него выходит, — но касание и нажатие фокус ей дают, и
 * справка открывается. На телефоне наведения нет, и это единственный путь к
 * ней.
 */
function HolderRow({
  holder,
  position,
  actions,
  extra,
}: {
  holder: OrgCardHolder
  position: OrgCardData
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
            'flex items-center gap-2 rounded-lg px-1.5 py-0.5 outline-none transition-colors hover:bg-muted/60',
            // Выключенный сотрудник место не освобождает, но в организации его
            // сейчас нет — карточка приглушена, а не спрятана.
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
            className="size-7 shrink-0 text-[12px]"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{name}</p>
            {holder.secondedTo ? (
              <p className="text-xs text-muted-foreground break-words">
                {position.projection === 'secondment'
                  ? t('org.secondedFrom', { unit: holder.homePssiName })
                  : `${t('secondment.secondedTo')}: ${holder.secondedTo}`}
              </p>
            ) : null}
          </div>
          {actions}
        </div>
      </HoverCardTrigger>
      <HoverCardContent align="start" side="top" className="space-y-1.5">
        <OrgHolderDetails
          holder={holder}
          title={position.title}
          unit={position.pssiName}
          homeUnit={
            position.projection === 'secondment'
              ? holder.homePssiName
              : undefined
          }
        >
          {extra}
        </OrgHolderDetails>
      </HoverCardContent>
    </HoverCard>
  )
}

/**
 * Узел дерева — должность, карточка — человек на ней.
 *
 * Рамка с подписью на верхней кромке, как у `fieldset` с `legend`: слева
 * название должности, справа подразделение и счётчик подчинённых должностей.
 * Внутри — человек: фото, имя, меню и справка по наведению; никого —
 * строка «Вакантно», и рамка пунктиром. Цифры направления — в подвале:
 * задачи самого человека и всех должностей под ним.
 *
 * Не настоящий `fieldset`: он для полей формы, а это узел дерева с ролью
 * `treeitem`. Похожесть — только в вёрстке.
 *
 * Подпись выходит за кромку наружу и места в карточке не занимает нарочно:
 * раскладка меряет узел, и узел — это рамка. Оставь под подпись отступ
 * внутри — середина узла ушла бы на полподписи выше середины рамки, и линии
 * связей приходили бы чуть выше, чем глаз ждёт. Просвет между соседями
 * подпись пропускает (`model/layout.ts`, `SPACING`).
 */
export function OrgNodeCard<T>({
  context,
  position,
  renderActions,
  renderExtraDetails,
}: {
  context: OrgNodeContext<T>
  position: OrgCardData
  /** Свой блок действий вместо меню по умолчанию. */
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
  const { node, status, loading, loadError, retry } = context
  const holder = position.holder

  // Чьи это цифры и действия — человека по имени, у вакансии — должности.
  const owner =
    holder === null ? position.title : holderName(holder, t('org.noName'))

  const actions = renderActions ? (
    renderActions(context, holder)
  ) : (
    <OrgNodeActions actions={context.actions} label={owner} />
  )

  return (
    // Ширина фиксирована только на широком экране: колонки уровней должны
    // стоять ровно. 352 px — чтобы на обычном мониторе рядом стояли три
    // уровня: с более широкой карточкой третий уходил за край, и раскрытие
    // выглядело так, будто ничего не произошло. На телефоне дерево — список
    // с отступом, и там своя ширина не нужна.
    <div
      className={cn(
        // Фон — как у страницы, а не отдельный цвет карточки: рамка тогда
        // единственная граница узла, ровно как у окна полотна вокруг.
        'relative flex w-full flex-col gap-0.5 rounded-xl border bg-background px-1.5 pt-2.5 pb-1.5 md:w-88',
        holder === null
          ? 'border-dashed border-muted-foreground/40'
          : STATUS_BORDER[status],
      )}
    >
      {/* Подпись на кромке: фон закрывает под ней линию рамки. Слева
          название, справа подразделение и счётчик; названию отдан остаток
          ширины, подразделение режется первым — его подсказывает и ветка. */}
      <div className="pointer-events-none absolute inset-x-1.5 -top-2 flex items-center justify-between gap-2 leading-4">
        <span className="min-w-0 truncate rounded-sm bg-background px-1.5 text-xs font-medium">
          {position.title}
        </span>
        <span className="flex shrink-0 items-center gap-1 rounded-sm bg-background px-1">
          {/* На телефоне подразделению отдано меньше: название должности
              там важнее, а целиком и то и другое есть в справке. */}
          <span className="max-w-32 truncate text-[12px] text-muted-foreground md:max-w-36">
            {position.pssiName}
          </span>
          <span className="pointer-events-auto">
            <ChildCountBadge context={context} />
          </span>
        </span>
      </div>

      {holder === null && position.projection === 'secondment-group' ? (
        <p className="px-1.5 py-1 text-sm text-muted-foreground">
          {t('org.temporaryMembers')}
        </p>
      ) : holder === null ? (
        <div className="flex items-center gap-2 rounded-lg px-1.5 py-0.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40 text-muted-foreground">
            <UserRound className="size-4" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground italic">
            {t('org.vacant')}
          </p>
          {actions}
        </div>
      ) : (
        <HolderRow
          holder={holder}
          position={position}
          actions={actions}
          extra={renderExtraDetails?.(context, holder)}
        />
      )}

      {node.metrics ? (
        <div className="px-1.5 pt-1 pb-0.5">
          <TaskBar metrics={node.metrics} status={status} label={owner} />
        </div>
      ) : null}

      {loading ? <Skeleton className="h-7 w-full" /> : null}

      {loadError ? (
        <Button variant="outline" size="sm" className="w-full" onClick={retry}>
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
