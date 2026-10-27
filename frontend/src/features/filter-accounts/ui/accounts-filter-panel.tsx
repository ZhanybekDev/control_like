import { groupSubdivisionOptions, useSubdivisionHierarchy } from '@/entities/config-option'
import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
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
 * Панель фильтров слева от таблицы «Пользователи»: область, район, назначение
 * и должности.
 *
 * Все четыре фильтра устроены одинаково: длинные административные названия
 * переносятся, а варианты ищутся по тексту и показывают число людей.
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
  const positionId = useId()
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
      <CardHeader className="pb-3">
        <CardTitle>{t('accounts.filters.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {/* Список сотрудников не пришёл — сказать об этом прямо, а не рисовать
            панель с пустыми списками, по которой не понять, что фильтры не
            работают. */}
        {isError || hierarchy.isError ? (
          <p className="text-sm text-destructive">
            {t('accounts.filters.loadFailed')}
          </p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2">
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
              wrapLabels
            />
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor={subdivisionId}>{t('accounts.filters.subdivision')}</Label>
            <SearchableSelect
              id={subdivisionId}
              value={filters.subdivision}
              onChange={onSubdivisionChange}
              options={groupSubdivisionOptions(subdivisionOptions, hierarchy.data ?? [], t('subdivisions.unassigned'))}
              ariaLabel={t('accounts.filters.subdivisionAria')}
              placeholder={t('accounts.filters.allSubdivisions')}
              searchPlaceholder={t('accounts.filters.searchSubdivision')}
              loading={isLoading || hierarchy.isLoading}
              wrapLabels
            />
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor={secondedToId}>{t('secondment.filterDestination')}</Label>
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
              wrapLabels
            />
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor={positionId}>{t('accounts.filters.position')}</Label>
            {isLoading ? (
              <Skeleton className="h-11 w-full" />
            ) : (
              <SearchableSelect
                id={positionId}
                value={filters.position}
                onChange={onPositionChange}
                options={positionOptions.map((option) => ({
                  value: option.value,
                  label: option.label,
                  hint: t('accounts.filters.peopleCount', { count: option.count }),
                }))}
                ariaLabel={t('accounts.filters.position')}
                placeholder={t('accounts.filters.allPositions')}
                searchPlaceholder={t('accounts.filters.position')}
                wrapLabels
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
