import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from './button'
import { SearchableSelect } from './searchable-select'

const PAGE_SIZE_OPTIONS = [25, 50, 75, 100] as const

// Default rows-per-page for paginated lists (first of PAGE_SIZE_OPTIONS).
export const DEFAULT_PAGE_SIZE = 25

// Client-side pagination footer: rows-per-page selector, the visible range of
// the total, the current page, and prev/next controls. The parent owns the page
// and page-size state (and does the slicing); this only renders the controls.
export function Pagination({
  page,
  pageCount,
  pageSize,
  rangeStart,
  rangeEnd,
  total,
  onPageChange,
  onPageSizeChange,
}: {
  page: number
  pageCount: number
  pageSize: number
  // 1-based index of the first visible item and the last, plus the grand total.
  rangeStart: number
  rangeEnd: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}) {
  const { t } = useTranslation()

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <span>{t('ui.pagination.perPage')}</span>
          {/* Свой список, а не нативный `<select>`: тот рисуется средствами
              операционной системы и в тёмной теме приложения выглядит чужим
              светлым окном. Поиска здесь не будет — вариантов меньше порога. */}
          <SearchableSelect
            size="sm"
            className="w-20"
            ariaLabel={t('ui.pagination.perPageLabel')}
            value={String(pageSize)}
            onChange={(value) => onPageSizeChange(Number(value))}
            options={PAGE_SIZE_OPTIONS.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
          />
        </div>
        <span>
          {t('ui.pagination.range', { from: rangeStart, to: rangeEnd, total })}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span>{t('ui.pagination.page', { page, pageCount })}</span>
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={t('ui.pagination.previous')}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          <ChevronLeft />
        </Button>
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={t('ui.pagination.next')}
          disabled={page >= pageCount}
          onClick={() => onPageChange(Math.min(pageCount, page + 1))}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}
