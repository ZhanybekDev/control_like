import { useSubdivisionHierarchy } from '@/entities/config-option'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Loader2, TriangleAlert } from 'lucide-react'
import { cn } from '@/shared/lib'
import { fetchActivity, fetchEmployeeCard, type ActivityRow } from '../api/activity-api'
import { EmployeeCardPanel } from './employee-card-panel'
import { PAGE_SIZES, paginate } from './paginate'
import {
  applyFilters,
  countByStatus,
  homeSubdivisionOf,
  STATUS_TITLES,
  statusOf,
  type Status,
} from './segment'
import { SubdivisionFilters } from './subdivision-filters'
import { KpdSubdivision } from './kpd-subdivision'

type SortKey = 'fullName' | 'pssiName' | 'reports'

// Ключи перевода, а не подписи: таблица объявлена вне компонента, где `t()`
// ещё нет, и переживает смену языка без пересоздания.
const COLUMNS: {
  key: SortKey
  labelKey: string
  numeric: boolean
  hintKey?: string
}[] = [
  { key: 'fullName', labelKey: 'activity.summary.employee', numeric: false },
  { key: 'pssiName', labelKey: 'accounts.columns.pssi', numeric: false },
  {
    key: 'reports',
    labelKey: 'activity.summary.reportDays',
    numeric: true,
    hintKey: 'activity.summary.reportDaysHint',
  },
]

const STATUS_STYLES: Record<Status, string> = {
  writes: 'border-transparent bg-muted',
  silent: 'border-destructive/40 text-destructive',
  unlinked: 'border-transparent bg-muted text-muted-foreground',
}

/**
 * Сводка за месяц: кто записывает КПД, а кто нет.
 *
 * Вместо общего списка людей — счётчики по состояниям, деление по ПССИ и поиск: со
 * временем в системе будут сотни аккаунтов из всех городов, и плоский список станет
 * бесполезным.
 *
 * Месяц приходит снаружи и общий для обеих вкладок страницы: два независимых состояния
 * означали бы, что человек переключил месяц, ушёл на соседнюю вкладку и видит другой
 * период, не понимая почему. Сброс страницы при смене месяца не нужен — `paginate`
 * приводит номер к диапазону сам, ради этого он и написан.
 */
export function MonthSummaryTab({ month }: { month: string }) {
  const { t } = useTranslation()
  const hierarchy = useSubdivisionHierarchy()
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [pssi, setPssi] = useState<string>('all')
  const [secondedTo, setSecondedTo] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: 'fullName',
    desc: false,
  })
  const [openEmployee, setOpenEmployee] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0])

  const summary = useQuery({
    queryKey: ['activity', month],
    queryFn: () => fetchActivity(month),
  })

  const card = useQuery({
    queryKey: ['activity', 'employee', openEmployee, month],
    queryFn: () => fetchEmployeeCard(openEmployee as number, month),
    enabled: openEmployee !== null,
  })

  const all = summary.data?.rows ?? []
  const counts = countByStatus(all)
  // Счётчики на плашках считаются по выбранному ПССИ, но без фильтра по состоянию —
  // иначе «Не пишут» показывала бы своё же число и перестала быть навигацией.
  const withinPssi = applyFilters(all, { status: 'all', pssi, search, secondedTo })
  const countsWithinPssi = countByStatus(withinPssi)

  // Фильтры и сортировка применяются ко ВСЕМ сотрудникам, а не к видимой странице: иначе
  // «кто не пишет» отвечало бы только про текущие 25 строк.
  const filtered = sortRows(applyFilters(all, { status, pssi, search, secondedTo }), sort.key, sort.desc)
  const view = paginate(filtered, page, pageSize)

  const reset = () => setPage(1)

  return (
    <>
      {summary.isPending && (
        <p className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {t('common.uploading')}
        </p>
      )}

      {summary.isError && (
        <p className="flex items-center gap-2 text-destructive">
          <TriangleAlert className="size-4" aria-hidden />
          {t('activity.neUdalosZagruzitAktivnost')}
        </p>
      )}

      {summary.isSuccess && (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-2">
            <StatusChip
              label={t('activity.summary.all')}
              count={withinPssi.length}
              active={status === 'all'}
              onClick={() => {
                setStatus('all')
                reset()
              }}
            />
            {(['silent', 'writes', 'unlinked'] as const).map((key) => (
              <StatusChip
                key={key}
                label={STATUS_TITLES[key]}
                count={countsWithinPssi[key]}
                active={status === key}
                tone={STATUS_STYLES[key]}
                onClick={() => {
                  setStatus(key)
                  reset()
                }}
              />
            ))}

            <SubdivisionFilters
              hierarchy={hierarchy.data}
              people={all}
              pssi={pssi}
              secondedTo={secondedTo}
              onPssiChange={(value) => {
                setPssi(value)
                reset()
              }}
              onSecondedToChange={(value) => {
                setSecondedTo(value)
                reset()
              }}
            />

            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                reset()
              }}
              placeholder={t('activity.summary.searchName')}
              className="rounded-md border bg-background px-2 py-1 text-sm"
            />
          </div>

          {counts.unlinked > 0 && (
            <p className="mb-4 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              {counts.unlinked} из {all.length} ещё не привязали Telegram — отметиться они
              физически не могут. Это решается кнопкой «Старт» у бота, а не разговором про КПД.
            </p>
          )}

          {filtered.length === 0 ? (
            <p className="text-muted-foreground">{t('activity.summary.noMatches')}</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th
                        scope="col"
                        className="w-12 border-r px-3 py-2 text-center font-medium"
                      >
                        №
                      </th>
                      {COLUMNS.map((column) => (
                        <th
                          key={column.key}
                          scope="col"
                          title={column.hintKey}
                          className={cn(
                            'px-3 py-2 font-medium',
                            column.numeric ? 'text-right' : 'text-left',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSort((previous) => ({
                                key: column.key,
                                desc: previous.key === column.key ? !previous.desc : true,
                              }))
                              reset()
                            }}
                            className="hover:underline"
                          >
                            {t(column.labelKey)}
                            {sort.key === column.key && (sort.desc ? ' ↓' : ' ↑')}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* Чередование фона и здесь: таблица нативная, и общий
                        `TableRow` со своей зеброй сюда не достаёт. */}
                    {view.items.map((row, index) => (
                      <tr
                        key={row.accountId}
                        className="border-t even:bg-muted/25 hover:bg-muted/60"
                      >
                        {/* `from` — номер первой строки страницы в общей
                            выборке, поэтому нумерация не начинается заново на
                            каждой странице. */}
                        <td className="border-r px-3 py-2 text-center tabular-nums text-muted-foreground">
                          {view.from + index}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => setOpenEmployee(row.accountId)}
                            className="text-primary hover:underline"
                          >
                            {row.fullName}
                          </button>
                          {statusOf(row) !== 'writes' && (
                            <span
                              className={cn(
                                'ml-2 rounded-full border px-2 py-0.5 text-xs',
                                STATUS_STYLES[statusOf(row)],
                              )}
                            >
                              {STATUS_TITLES[statusOf(row)]}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground"><KpdSubdivision person={row} /></td>
                        {/* Ноль выделен: месяц без единого КПД — это то, ради
                            чего сводку и открывают. */}
                        <td
                          className={cn(
                            'px-3 py-2 text-right tabular-nums',
                            row.reports === 0 && 'font-semibold text-destructive',
                          )}
                        >
                          {row.reports}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-muted-foreground">
                  Показано {view.from}–{view.to} из {view.total}
                </span>

                <label className="flex items-center gap-2">
                  <span className="text-muted-foreground">{t('activity.summary.onPage')}</span>
                  <select
                    value={pageSize}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value))
                      reset()
                    }}
                    className="rounded-md border bg-background px-2 py-1"
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage(view.page - 1)}
                    disabled={view.page <= 1}
                    className="rounded-md border px-3 py-1 disabled:opacity-40"
                  >
                    {t('activity.nazad')}
                  </button>
                  <span className="text-muted-foreground">
                    {view.page} / {view.pages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage(view.page + 1)}
                    disabled={view.page >= view.pages}
                    className="rounded-md border px-3 py-1 disabled:opacity-40"
                  >
                    {t('activity.vpered')}
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      <EmployeeCardPanel
        open={openEmployee !== null}
        query={card}
        onClose={() => setOpenEmployee(null)}
      />
    </>
  )
}

function StatusChip({
  label,
  count,
  active,
  tone,
  onClick,
}: {
  label: string
  count: number
  active: boolean
  tone?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn('rounded-full border px-3 py-1 text-sm', tone, active && 'ring-2 ring-ring/50')}
    >
      {label} <span className="font-semibold">{count}</span>
    </button>
  )
}

export function sortRows(rows: ActivityRow[], key: SortKey, desc: boolean): ActivityRow[] {
  const sorted = [...rows].sort((left, right) => {
    if (key === 'fullName') return left.fullName.localeCompare(right.fullName, 'ru')
    if (key === 'pssiName') return homeSubdivisionOf(left).localeCompare(homeSubdivisionOf(right), 'ru')
    return Number(left[key]) - Number(right[key])
  })
  return desc ? sorted.reverse() : sorted
}
