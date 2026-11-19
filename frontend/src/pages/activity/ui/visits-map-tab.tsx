import { Component, Suspense, use, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Loader2, MapPinOff, RefreshCw, RotateCcw, TriangleAlert } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
import { useIntlLocale } from '@/shared/i18n'
import { cn, toDisplayDate } from '@/shared/lib'
import { Button } from '@/shared/ui'
import { useNameLabels } from '@/entities/config-option'
import { useHasPermission } from '@/entities/session'
import {
  countByRegion,
  isMapTooManyError,
  useVideoVisitMap,
  videoReportTime,
  type AdminVideoReportView,
  type VideoVisitMapFilters,
} from '@/entities/video-report'
import { VideoReportFilters, videoReportsToday } from '@/features/filter-video-reports'
import { VideoReportItem } from '@/widgets/video-report-item'
import type { VisitsMapProps } from '@/widgets/video-visits-map'
import { visitsMapModule } from '../lib/visits-map-module'

const EMPTY: readonly AdminVideoReportView[] = []

/** Что открыто в панели поверх списка: один выезд или выезды одной точки. */
type Focus = { kind: 'report'; id: string } | { kind: 'group'; ids: string[] }

/**
 * «Карта выездов» — где за день снимали видеоотчёты (`videoReports.view`).
 *
 * Области окрашены по числу выездов дня, точки — по GPS. Область выезда — его
 * поле `region` (то, что выбрал судисполнитель), а не попадание GPS в
 * полигон: так же считает сводка КПД. Панель справа (на телефоне — под
 * картой): области со счётчиками → выезды области → карточка выезда с видео.
 *
 * Смена дня или фильтра сбрасывает выбор. Пока грузится другой день, на
 * экране прежний — помеченный `aria-busy` и приглушённый, а заголовок дня
 * берётся из ответа, а не из фильтра: прошлый день не выдаётся за новый.
 */
export function VisitsMapTab() {
  const { t } = useTranslation()
  const canManage = useHasPermission('videoReports.manage')
  const canDelete = useHasPermission('videoReports.delete')

  const [filters, setFilters] = useState<VideoVisitMapFilters>(() => ({
    day: videoReportsToday(),
    pssi: '',
    caseNumber: '',
  }))
  const [region, setRegion] = useState<string | null>(null)
  const [focus, setFocus] = useState<Focus | null>(null)
  const visits = useVideoVisitMap(filters)
  const items = visits.data?.items ?? EMPTY
  const stale = visits.isPlaceholderData

  // Выбранного выезда в перечитанных данных может не быть (удалили, сменился
  // фильтр) — тогда выбора нет, а не карточка-призрак.
  const focused = useMemo(() => {
    if (focus === null) return null
    const wanted = new Set(focus.kind === 'report' ? [focus.id] : focus.ids)
    const found = items.filter((item) => wanted.has(item.id))
    return found.length === 0 ? null : { kind: focus.kind, items: found }
  }, [focus, items])

  return (
    <div className="space-y-4">
      <VideoReportFilters
        value={filters}
        dayRequired
        onChange={(next) => {
          setFilters(next)
          setRegion(null)
          setFocus(null)
        }}
      />

      {visits.isPending ? <Pending text={t('common.loading')} /> : null}

      {visits.isError ? (
        isMapTooManyError(visits.error) ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t('visitsMap.tooMany')}
          </p>
        ) : (
          <Failure text={requestFailureText(visits.error, t)} onRetry={() => void visits.refetch()} />
        )
      ) : null}

      {visits.data ? (
        <MapLoadBoundary>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <div aria-busy={stale} className={cn('min-w-0 transition-opacity', stale && 'opacity-60')}>
              <Suspense
                fallback={
                  <div className="flex h-[60dvh] min-h-80 items-center justify-center rounded-xl border lg:h-[70dvh]">
                    <Pending text={t('visitsMap.loading')} />
                  </div>
                }
              >
                <LazyVisitsMap
                  items={items}
                  selectedRegion={region}
                  selectedReportId={focused?.kind === 'report' ? focused.items[0].id : null}
                  onSelectRegion={(next) => {
                    setRegion(next)
                    setFocus(null)
                  }}
                  onSelectReport={(id) => setFocus({ kind: 'report', id })}
                  onSelectGroup={(ids) => setFocus({ kind: 'group', ids })}
                />
              </Suspense>
            </div>

            <aside
              aria-busy={stale}
              className={cn('min-w-0 space-y-4 transition-opacity', stale && 'opacity-60')}
            >
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold">
                  {t('visitsMap.dayTitle', { date: toDisplayDate(visits.data.day) })}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t('visitsMap.total', { count: items.length })}
                </p>
              </div>

              {focused !== null ? (
                <div className="space-y-3">
                  <BackButton label={t('visitsMap.backToList')} onClick={() => setFocus(null)} />
                  {focused.kind === 'group' ? (
                    <p className="text-sm font-medium">
                      {t('visitsMap.groupTitle', { count: focused.items.length })}
                    </p>
                  ) : null}
                  <ul className="space-y-3">
                    {focused.items.map((report) => (
                      <li key={report.id}>
                        <VideoReportItem report={report} canManage={canManage} canDelete={canDelete} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : region !== null ? (
                <RegionVisits
                  region={region}
                  items={items}
                  onBack={() => setRegion(null)}
                  onSelect={(id) => setFocus({ kind: 'report', id })}
                />
              ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('visitsMap.empty')}</p>
              ) : (
                <Suspense fallback={<Pending text={t('visitsMap.loading')} />}>
                  <RegionList items={items} onSelect={setRegion} />
                </Suspense>
              )}
            </aside>
          </div>
        </MapLoadBoundary>
      ) : null}
    </div>
  )
}

function LazyVisitsMap(props: VisitsMapProps) {
  const { VisitsMap } = use(visitsMapModule.load())
  return <VisitsMap {...props} />
}

/**
 * Области со счётчиками выездов дня, больше — выше. Область выезда, для
 * которой на карте нет границ (новое значение справочника), остаётся в списке
 * с пометкой — из счёта она не пропадает.
 */
function RegionList({
  items,
  onSelect,
}: {
  items: readonly AdminVideoReportView[]
  onSelect: (region: string) => void
}) {
  const { t } = useTranslation()
  const labels = useNameLabels()
  const { MAPPED_REGIONS } = use(visitsMapModule.load())

  const rows = useMemo(() => {
    const counts = countByRegion(items)
    const names = new Set([...MAPPED_REGIONS, ...counts.keys()])
    return [...names]
      .map((name) => ({
        name,
        label: labels.region(name),
        count: counts.get(name) ?? 0,
        mapped: MAPPED_REGIONS.has(name),
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  }, [items, labels, MAPPED_REGIONS])

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium text-muted-foreground">{t('visitsMap.regions')}</h3>
      <ul className="divide-y rounded-xl border">
        {rows.map((row) => (
          <li key={row.name}>
            <button
              type="button"
              onClick={() => onSelect(row.name)}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
            >
              <span className="min-w-0">
                <span className="block break-words">{row.label}</span>
                {row.mapped ? null : (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPinOff className="size-3" aria-hidden />
                    {t('visitsMap.noShape')}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-medium tabular-nums">{row.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Выезды одной области по времени; нажатие — карточка выезда. */
function RegionVisits({
  region,
  items,
  onBack,
  onSelect,
}: {
  region: string
  items: readonly AdminVideoReportView[]
  onBack: () => void
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const labels = useNameLabels()
  const visits = useMemo(() => items.filter((item) => item.region === region), [items, region])

  return (
    <section className="space-y-3">
      <BackButton label={t('visitsMap.allRegions')} onClick={onBack} />
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium break-words">{labels.region(region)}</h3>
        <span className="text-sm font-medium tabular-nums">{visits.length}</span>
      </div>
      {visits.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('visitsMap.regionEmpty')}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {visits.map((visit) => (
            <li key={visit.id}>
              <button
                type="button"
                onClick={() => onSelect(visit.id)}
                className="flex w-full items-start gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {videoReportTime(visit.startedAt, locale)}
                </span>
                <span className="min-w-0">
                  <span className="block break-words">{visit.fullName}</span>
                  <span className="block text-xs break-all text-muted-foreground">
                    {t('videoReports.caseNumber', { number: visit.caseNumber })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-2" onClick={onClick}>
      <ArrowLeft />
      {label}
    </Button>
  )
}

function Pending({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {text}
    </p>
  )
}

function Failure({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {text}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RotateCcw />
        {t('common.retry')}
      </Button>
    </div>
  )
}

/**
 * Карта не показалась — чаще всего не загрузился её чанк: пропала сеть или
 * после выкатки старого чанка уже нет. Вместо упавшей страницы — понятный
 * текст, «Повторить» (сеть вернулась) и «Обновить страницу» (новая версия
 * приложения: старый чанк не появится, повтор тут не поможет). В приложении
 * нет общей границы ошибок, и отказ ленивой загрузки иначе ронял бы всё
 * дерево. Техническое сообщение человеку не показывается — React сам пишет
 * пойманную ошибку в консоль.
 */
class MapLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <MapLoadFailure
          onRetry={() => {
            visitsMapModule.reset()
            this.setState({ failed: false })
          }}
        />
      )
    }
    return this.props.children
  }
}

function MapLoadFailure({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t('visitsMap.loadFailed')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCcw />
          {t('common.retry')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
          <RefreshCw />
          {t('visitsMap.reloadPage')}
        </Button>
      </div>
    </div>
  )
}
