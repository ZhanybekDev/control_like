import { useId, useMemo } from 'react'
import { cn } from '@/shared/lib'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Label,
  SearchableSelect,
  Skeleton,
} from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import {
  ALL_SUBDIVISIONS_LABEL,
  buildPositionOptions,
  buildSubdivisionOptions,
} from '../model/filters'
import type { AccountsFilters } from '../model/types'

/**
 * Строка списка должностей.
 *
 * Внутри настоящий `input[type=radio]`, спрятанный визуально: одиночный выбор
 * так и читается вспомогательными технологиями, а стрелки внутри группы
 * начинают работать сами, без ручного управления фокусом.
 */
function PositionRow({
  name,
  label,
  count,
  checked,
  onSelect,
}: {
  name: string
  label: string
  count: number
  checked: boolean
  onSelect: () => void
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
        checked
          ? 'bg-accent text-accent-foreground'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        className="sr-only"
      />
      <span className="min-w-0 truncate" title={label}>
        {label}
      </span>
      <span className="shrink-0 text-xs tabular-nums opacity-70">{count}</span>
    </label>
  )
}

/**
 * Панель фильтров слева от таблицы «Пользователи»: район сверху, должности под
 * ним.
 *
 * Район — выпадающий список: их почти шесть десятков, и в столбик они вытеснили
 * бы таблицу с экрана. Должности — список на виду: их около десятка, и по нему
 * сразу видно, кого в выбранном районе сколько, — ради этого его и открывать не
 * нужно. Выбор в обоих одиночный.
 */
export function AccountsFilterPanel({
  filters,
  onSubdivisionChange,
  onPositionChange,
  className,
}: {
  filters: AccountsFilters
  onSubdivisionChange: (subdivision: string) => void
  onPositionChange: (position: string) => void
  className?: string
}) {
  const { data: accounts, isLoading, isError } = useAccounts()
  const subdivisionId = useId()
  const positionGroup = useId()
  const list = useMemo(() => accounts ?? [], [accounts])

  const subdivisionOptions = useMemo(
    () =>
      buildSubdivisionOptions(list, filters.subdivision).map((option) => ({
        value: option.value,
        label: option.label,
        // Счётчик второй строкой пункта, а не внутри подписи: подпись — это
        // название района, и число в ней мешало бы искать по набранному тексту.
        hint: `${option.count} чел.`,
      })),
    [list, filters.subdivision],
  )
  const positionOptions = useMemo(
    () => buildPositionOptions(list, filters.subdivision, filters.position),
    [list, filters.subdivision, filters.position],
  )

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Фильтры</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Список сотрудников не пришёл — сказать об этом прямо, а не рисовать
            панель с пустыми списками, по которой не понять, что фильтры не
            работают. */}
        {isError ? (
          <p className="text-sm text-destructive">
            Список сотрудников не загрузился — фильтровать нечего. Обновите
            страницу.
          </p>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor={subdivisionId}>Район</Label>
          <SearchableSelect
            id={subdivisionId}
            value={filters.subdivision}
            onChange={onSubdivisionChange}
            options={subdivisionOptions}
            ariaLabel="Район (ПССИ)"
            // Пустое значение — это и есть «все районы»: подпись пункта и
            // подпись незаполненного поля обязаны совпадать.
            placeholder={ALL_SUBDIVISIONS_LABEL}
            searchPlaceholder="Поиск района…"
            loading={isLoading}
          />
        </div>

        {/* `min-w-0` обязателен: у `fieldset` собственная минимальная ширина по
            содержимому, и строки с `truncate` (они `nowrap`) растянули бы группу
            за край карточки вместо того, чтобы обрезаться. */}
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium">Должность</legend>
          {isLoading ? (
            <div className="space-y-1">
              {[0, 1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-9 w-full" />
              ))}
            </div>
          ) : (
            // Список ограничен по высоте и прокручивается внутри: панель
            // закреплена при прокрутке страницы и не должна перерастать экран.
            <div className="max-h-96 space-y-0.5 overflow-y-auto pr-1">
              {positionOptions.map((option) => (
                <PositionRow
                  key={option.value}
                  name={positionGroup}
                  label={option.label}
                  count={option.count}
                  checked={filters.position === option.value}
                  onSelect={() => onPositionChange(option.value)}
                />
              ))}
            </div>
          )}
        </fieldset>
      </CardContent>
    </Card>
  )
}
