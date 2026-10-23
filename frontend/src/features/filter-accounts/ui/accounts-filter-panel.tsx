import { useSubdivisionHierarchy, groupSubdivisionOptions } from '@/entities/config-option'
import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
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
  DEFAULT_ACCOUNTS_FILTERS,
  buildPositionOptions,
  buildRegionOptions,
  buildSecondmentOptions,
  buildSubdivisionOptions,
  matchesAccountFilters,
} from '../model/filters'
import { ALL_REGIONS, ALL_SUBDIVISIONS } from '../model/types'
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
 * Панель фильтров слева от таблицы «Пользователи»: область, район, назначение
 * и должности.
 *
 * Район — выпадающий список: их почти шесть десятков, и в столбик они вытеснили
 * бы таблицу с экрана. Должности — список на виду: их около десятка, и по нему
 * сразу видно, кого в выбранном районе сколько, — ради этого его и открывать не
 * нужно. Выбор в обоих одиночный.
 */
export function AccountsFilterPanel({
  filters,
  onRegionChange,
  onSubdivisionChange,
  onPositionChange,
  onSecondedToChange,
  className,
}: {
  filters: AccountsFilters
  onRegionChange: (region: string) => void
  onSubdivisionChange: (subdivision: string) => void
  onPositionChange: (position: string) => void
  onSecondedToChange: (secondedTo: string) => void
  className?: string
}) {
  const { t } = useTranslation()
  const hierarchy = useSubdivisionHierarchy()
  const { data: accounts, isLoading, isError } = useAccounts()
  const regionId = useId()
  const subdivisionId = useId()
  const secondedToId = useId()
  const positionGroup = useId()
  const list = useMemo(
    () => (accounts ?? []).filter((account) =>
      matchesAccountFilters(account, {
        ...DEFAULT_ACCOUNTS_FILTERS,
        subdivision: ALL_SUBDIVISIONS,
        region: filters.region,
      }, hierarchy.data),
    ),
    [accounts, filters.region, hierarchy.data],
  )
  const configuredSubdivisions = useMemo(
    () =>
      (hierarchy.data ?? [])
        .filter((option) =>
          filters.region === ALL_REGIONS || String(option.regionId) === filters.region,
        )
        .map((option) => option.value),
    [hierarchy.data, filters.region],
  )

  const regionOptions = useMemo(
    () => buildRegionOptions(
      accounts ?? [], hierarchy.data ?? [], t('accounts.filters.allRegions'), filters.secondedTo,
    ).map((option) => ({
        value: option.value,
        label: option.label,
        hint: t('accounts.filters.peopleCount', { count: option.count }),
      })),
    [accounts, hierarchy.data, t, filters.secondedTo],
  )

  const subdivisionOptions = useMemo(
    () =>
      buildSubdivisionOptions(
        list,
        configuredSubdivisions,
        filters.subdivision,
        t('accounts.filters.allSubdivisions'),
        filters.secondedTo,
      ).filter((option) =>
        filters.region === ALL_REGIONS ||
        option.value === ALL_SUBDIVISIONS ||
        configuredSubdivisions.includes(option.value) ||
        option.value === filters.subdivision,
      ).map((option) => ({
        value: option.value,
        label: option.label,
        // Счётчик второй строкой пункта, а не внутри подписи: подпись — это
        // название района, и число в ней мешало бы искать по набранному тексту.
        hint: t('accounts.filters.peopleCount', { count: option.count }),
      })),
    [
      list,
      configuredSubdivisions,
      filters.subdivision,
      filters.secondedTo,
      filters.region,
      t,
    ],
  )
  const positionOptions = useMemo(
    () =>
      buildPositionOptions(
        accounts ?? [],
        filters.subdivision,
        filters.position,
        {
          all: t('accounts.filters.allPositions'),
          none: t('accounts.filters.noPosition'),
        },
        filters.secondedTo,
        filters.region,
        hierarchy.data,
      ),
    [accounts, filters.subdivision, filters.position, filters.secondedTo, filters.region, hierarchy.data, t],
  )
  const secondmentOptions = useMemo(
    () =>
      buildSecondmentOptions(
        accounts ?? [],
        filters.secondedTo,
        t('secondment.allDestinations'),
        filters.region,
        hierarchy.data,
      ),
    [accounts, filters.secondedTo, filters.region, hierarchy.data, t],
  )

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{t('accounts.filters.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Список сотрудников не пришёл — сказать об этом прямо, а не рисовать
            панель с пустыми списками, по которой не понять, что фильтры не
            работают. */}
        {isError || hierarchy.isError ? (
          <p className="text-sm text-destructive">
            {t('accounts.filters.loadFailed')}
          </p>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor={regionId}>{t('accounts.filters.region')}</Label>
          <SearchableSelect
            id={regionId}
            value={filters.region}
            onChange={onRegionChange}
            options={regionOptions}
            ariaLabel={t('accounts.filters.region')}
            placeholder={t('accounts.filters.allRegions')}
            searchPlaceholder={t('accounts.filters.searchRegion')}
            loading={isLoading || hierarchy.isLoading}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={subdivisionId}>
            {t('accounts.filters.subdivision')}
          </Label>
          <SearchableSelect
            id={subdivisionId}
            value={filters.subdivision}
            onChange={onSubdivisionChange}
            options={groupSubdivisionOptions(subdivisionOptions, hierarchy.data ?? [], t('subdivisions.unassigned'))}
            ariaLabel={t('accounts.filters.subdivisionAria')}
            // Пустое значение — это и есть «все районы»: подпись пункта и
            // подпись незаполненного поля обязаны совпадать.
            placeholder={t('accounts.filters.allSubdivisions')}
            searchPlaceholder={t('accounts.filters.searchSubdivision')}
            loading={isLoading || hierarchy.isLoading}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={secondedToId}>
            {t('secondment.filterDestination')}
          </Label>
          <SearchableSelect
            id={secondedToId}
            value={filters.secondedTo}
            onChange={onSecondedToChange}
            options={groupSubdivisionOptions(secondmentOptions.map((option) => ({
              value: option.value,
              label: option.label,
              hint: t('accounts.filters.peopleCount', { count: option.count }),
            })), hierarchy.data ?? [], t('subdivisions.unassigned'))}
            ariaLabel={t('secondment.filterDestination')}
            placeholder={t('secondment.allDestinations')}
            searchPlaceholder={t('secondment.searchDestination')}
            loading={isLoading}
          />
        </div>

        {/* `min-w-0` обязателен: у `fieldset` собственная минимальная ширина по
            содержимому, и строки с `truncate` (они `nowrap`) растянули бы группу
            за край карточки вместо того, чтобы обрезаться. */}
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium">
            {t('accounts.filters.position')}
          </legend>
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
