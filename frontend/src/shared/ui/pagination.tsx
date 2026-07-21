import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './button'

const PAGE_SIZE_OPTIONS = [25, 50, 75, 100] as const

// Default rows-per-page for paginated lists (first of PAGE_SIZE_OPTIONS).
export const DEFAULT_PAGE_SIZE = 25

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'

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
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-2">
          <span>Показывать по</span>
          <select
            className={selectClass}
            value={pageSize}
            aria-label="Количество строк на странице"
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <span>
          {rangeStart}–{rangeEnd} из {total}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span>
          Стр. {page} из {pageCount}
        </span>
        <Button
          size="icon-sm"
          variant="outline"
          aria-label="Предыдущая страница"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          <ChevronLeft />
        </Button>
        <Button
          size="icon-sm"
          variant="outline"
          aria-label="Следующая страница"
          disabled={page >= pageCount}
          onClick={() => onPageChange(Math.min(pageCount, page + 1))}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}
