import { useMemo, useState } from 'react'
import { Search, Trash2 } from 'lucide-react'
import {
  CV_STATUSES,
  CV_STATUS_LABELS,
  useCvApplications,
  useDeleteCvApplication,
  type CvApplicationSummary,
  type CvStatus,
} from '@/entities/cv-application'
import { cn, formatBirthDate } from '@/shared/lib'
import {
  Button,
  DEFAULT_PAGE_SIZE,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui'
import { CvDetail } from './cv-detail'
import { CvStatusSelect } from './cv-status-select'

const COLUMN_COUNT = 6
const ANY = 'any'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'

function fullName(cv: CvApplicationSummary): string {
  return [cv.lastName, cv.firstName, cv.middleName].filter(Boolean).join(' ')
}

function matchesQuery(cv: CvApplicationSummary, query: string): boolean {
  if (!query) return true
  return [fullName(cv), cv.phone, cv.city, cv.vacancy]
    .join(' ')
    .toLowerCase()
    .includes(query.toLowerCase())
}

// The admin list of candidate questionnaires: search, filters, pagination, and
// a row that opens the full CV.
export function CvApplicationsTable() {
  const { data: applications, isLoading } = useCvApplications()
  const remove = useDeleteCvApplication()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<CvStatus | typeof ANY>(ANY)
  const [vacancy, setVacancy] = useState<string>(ANY)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)
  const [viewing, setViewing] = useState<CvApplicationSummary | null>(null)

  // Vacancies actually present in the data, so the filter never offers an
  // option that would return nothing.
  const vacancies = useMemo(
    () => [...new Set((applications ?? []).map((cv) => cv.vacancy))].sort(),
    [applications],
  )

  const filtered = useMemo(
    () =>
      (applications ?? []).filter(
        (cv) =>
          matchesQuery(cv, query) &&
          (status === ANY || cv.status === status) &&
          (vacancy === ANY || cv.vacancy === vacancy),
      ),
    [applications, query, status, vacancy],
  )

  // Any filter change collapses back to the first page, so the view never lands
  // out of range with nothing on it.
  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value)
    setPage(1)
  }

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize)

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:min-w-56 sm:flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => resetPage(setQuery)(event.target.value)}
            placeholder="Поиск: ФИО, телефон, город, вакансия…"
            className="pl-8"
            aria-label="Поиск по анкетам"
          />
        </div>
        <select
          className={cn(selectClass, "w-full sm:w-auto")}
          value={status}
          aria-label="Фильтр по статусу"
          onChange={(event) =>
            resetPage(setStatus)(event.target.value as CvStatus | typeof ANY)
          }
        >
          <option value={ANY}>Все статусы</option>
          {CV_STATUSES.map((value) => (
            <option key={value} value={value}>
              {CV_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
        <select
          className={cn(selectClass, "w-full sm:w-auto")}
          value={vacancy}
          aria-label="Фильтр по вакансии"
          onChange={(event) => resetPage(setVacancy)(event.target.value)}
        >
          <option value={ANY}>Все вакансии</option>
          {vacancies.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Кандидат</TableHead>
              <TableHead>Вакансия</TableHead>
              <TableHead>Город</TableHead>
              <TableHead>Телефон</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead className="text-right">Действия</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              [0, 1, 2, 3, 4].map((n) => (
                <TableRow key={n}>
                  <TableCell colSpan={COLUMN_COUNT}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={COLUMN_COUNT}
                  className="py-10 text-center text-muted-foreground"
                >
                  {applications && applications.length > 0
                    ? 'Ничего не найдено по заданному фильтру.'
                    : 'Пока нет ни одной анкеты.'}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((cv) => (
                <TableRow key={cv.id}>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => setViewing(cv)}
                      className="flex flex-col text-left transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none"
                      title="Открыть анкету"
                    >
                      <span className="font-medium">{fullName(cv)}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatBirthDate(cv.createdAt.slice(0, 10))}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {cv.vacancy}
                  </TableCell>
                  <TableCell className="whitespace-normal">{cv.city}</TableCell>
                  <TableCell className="tabular-nums">{cv.phone}</TableCell>
                  <TableCell>
                    <CvStatusSelect id={cv.id} status={cv.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Удалить анкету: ${fullName(cv)}`}
                      disabled={remove.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Удалить анкету «${fullName(cv)}»? Действие необратимо.`,
                          )
                        ) {
                          remove.mutate(cv.id)
                        }
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {filtered.length > 0 ? (
        <Pagination
          page={currentPage}
          pageCount={pageCount}
          pageSize={pageSize}
          rangeStart={start + 1}
          rangeEnd={Math.min(start + pageSize, filtered.length)}
          total={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={resetPage(setPageSize)}
        />
      ) : null}

      <Dialog
        open={viewing !== null}
        onOpenChange={(open) => !open && setViewing(null)}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {viewing ? `Анкета: ${fullName(viewing)}` : 'Анкета'}
            </DialogTitle>
          </DialogHeader>
          {viewing ? <CvDetail id={viewing.id} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
