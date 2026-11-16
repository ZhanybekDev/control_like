import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { localizedName, useConfigOptions, useNameLabels } from '@/entities/config-option'
import {
  useAddOrgUnitMembers,
  useOrgCandidates,
  useUpdateOrgUnit,
  type OrgCandidate,
  type OrgUnit,
} from '@/entities/org'
import { cn } from '@/shared/lib'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  SearchableSelect,
  useToast,
} from '@/shared/ui'

type Source = 'position' | 'subdivision' | 'person'
type Scope = 'all' | 'chosen'

/**
 * Пополнить состав блока. Три источника:
 * - должность — «всех с этой должностью» (должность уходит в состав блока,
 *   новые люди с ней появятся сами) или выбрать конкретных;
 * - подразделение — «всё подразделение» так же или выбрать конкретных;
 * - сотрудник — выбрать из списка всех (поиск по ФИО его сужает).
 *
 * «Все» меняет состав блока (`configuration.manage`, `canCompose`), выбор
 * конкретных добавляет людей поимённо (`accounts.manage`, `canPick`).
 */
export function AddToUnitDialog({
  unit,
  open,
  onOpenChange,
  canCompose,
  canPick,
}: {
  unit: OrgUnit
  open: boolean
  onOpenChange: (open: boolean) => void
  canCompose: boolean
  canPick: boolean
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const { toast } = useToast()
  const { data: options } = useConfigOptions()
  const candidates = useOrgCandidates(open)
  const update = useUpdateOrgUnit()
  const add = useAddOrgUnitMembers()

  const [source, setSource] = useState<Source>('position')
  const [value, setValue] = useState('')
  const [scope, setScope] = useState<Scope>(canCompose ? 'all' : 'chosen')
  const [chosen, setChosen] = useState<number[]>([])
  const [query, setQuery] = useState('')

  const reset = (): void => {
    setSource('position')
    setValue('')
    setScope(canCompose ? 'all' : 'chosen')
    setChosen([])
    setQuery('')
    update.reset()
    add.reset()
  }

  const matching = useMemo<OrgCandidate[]>(() => {
    const people = candidates.data ?? []
    if (source === 'position') {
      return value === '' ? [] : people.filter((p) => p.position === value)
    }
    if (source === 'subdivision') {
      return value === '' ? [] : people.filter((p) => p.pssiName === value)
    }
    return people
  }, [candidates.data, source, value])

  const listed = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('ru')
    if (needle === '') return matching
    return matching.filter((p) =>
      [
        p.fullName,
        p.position,
        p.position && names.position(p.position),
        p.pssiName,
        p.pssiName && names.subdivision(p.pssiName),
      ]
        .filter((v): v is string => Boolean(v))
        .some((v) => v.toLocaleLowerCase('ru').includes(needle)),
    )
  }, [matching, query, names])

  const choices = (category: 'position' | 'subdivision') =>
    (options ?? [])
      .filter((option) => option.category === category)
      .map((option) => ({
        value: option.value,
        label: category === 'position' ? names.position(option.value) : names.subdivision(option.value),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'))

  const already =
    source === 'position'
      ? unit.positions.includes(value)
      : source === 'subdivision'
        ? unit.subdivisions.includes(value)
        : false
  const wholeScope = source !== 'person' && scope === 'all'
  const pending = update.isPending || add.isPending
  const valid = wholeScope
    ? value !== '' && !already && canCompose
    : chosen.length > 0 && canPick

  const done = (): void => {
    toast({ title: t('orgUnits.added') })
    reset()
    onOpenChange(false)
  }

  const submit = (): void => {
    if (!valid) return
    if (wholeScope && source === 'position') {
      update.mutate(
        { id: unit.id, positions: [...unit.positions, value] },
        { onSuccess: done },
      )
    } else if (wholeScope && source === 'subdivision') {
      update.mutate(
        { id: unit.id, subdivisions: [...unit.subdivisions, value] },
        { onSuccess: done },
      )
    } else {
      add.mutate({ unitId: unit.id, accountIds: chosen }, { onSuccess: done })
    }
  }

  const toggle = (accountId: number): void =>
    setChosen((current) =>
      current.includes(accountId)
        ? current.filter((id) => id !== accountId)
        : [...current, accountId],
    )

  const segmented = <T extends string>(
    label: string,
    current: T,
    items: readonly { value: T; label: string; disabled?: boolean }[],
    onChange: (next: T) => void,
  ) => (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-lg bg-muted p-1"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="radio"
          aria-checked={current === item.value}
          disabled={item.disabled}
          onClick={() => onChange(item.value)}
          className={cn(
            'rounded-md px-2 py-1.5 text-sm transition-colors disabled:opacity-50',
            current === item.value
              ? 'bg-background font-medium shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )

  const allLabel =
    source === 'position'
      ? t('orgUnits.addAllPosition', { count: matching.length })
      : t('orgUnits.addAllSubdivision', { count: matching.length })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('orgUnits.addToTitle', { name: localizedName(unit.name, unit, names.language) })}</DialogTitle>
          <DialogDescription>{t('orgUnits.addToDescription')}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {segmented<Source>(
            t('orgUnits.addSource'),
            source,
            [
              { value: 'position', label: t('orgUnits.sourcePosition') },
              { value: 'subdivision', label: t('orgUnits.sourceSubdivision') },
              {
                value: 'person',
                label: t('orgUnits.sourcePerson'),
                disabled: !canPick,
              },
            ],
            (next) => {
              setSource(next)
              setValue('')
              setChosen([])
              setQuery('')
              setScope(canCompose && next !== 'person' ? 'all' : 'chosen')
            },
          )}
          {source !== 'person' ? (
            <SearchableSelect
              value={value}
              onChange={(next) => {
                setValue(next)
                setChosen([])
              }}
              options={choices(source)}
              placeholder={
                source === 'position'
                  ? t('orgUnits.pickPosition')
                  : t('orgUnits.pickSubdivision')
              }
              ariaLabel={
                source === 'position'
                  ? t('orgUnits.pickPosition')
                  : t('orgUnits.pickSubdivision')
              }
              wrapLabels
            />
          ) : (
            <Input
              aria-label={t('orgUnits.searchPerson')}
              placeholder={t('orgUnits.searchPerson')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          {source !== 'person' && value !== '' ? (
            segmented<Scope>(
              t('orgUnits.addScope'),
              scope,
              [
                { value: 'all', label: allLabel, disabled: !canCompose },
                {
                  value: 'chosen',
                  label: t('orgUnits.addChosen'),
                  disabled: !canPick,
                },
              ],
              (next) => {
                setScope(next)
                setChosen([])
              },
            )
          ) : null}
          {wholeScope && value !== '' ? (
            <p className="text-xs text-muted-foreground">
              {already
                ? t('orgUnits.alreadyInBlock')
                : source === 'position'
                  ? t('orgUnits.allPositionHint')
                  : t('orgUnits.allSubdivisionHint')}
            </p>
          ) : null}
          {!wholeScope && (source === 'person' || value !== '') ? (
            <>
              {source !== 'person' && matching.length > 10 ? (
                <Input
                  aria-label={t('orgUnits.search')}
                  placeholder={t('orgUnits.search')}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              ) : null}
              <div
                role="group"
                aria-label={t('orgUnits.peopleGroup')}
                className="-mx-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1"
              >
                {candidates.isPending ? (
                  <p className="py-2 text-sm text-muted-foreground">
                    {t('common.loading')}
                  </p>
                ) : listed.length === 0 ? (
                  <p className="py-2 text-sm text-muted-foreground">
                    {t('orgUnits.nothingFound')}
                  </p>
                ) : (
                  listed.map((person) => {
                    const inBlock = person.unitIds.includes(unit.id)
                    return (
                      <label
                        key={person.accountId}
                        className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50"
                      >
                        <input
                          type="checkbox"
                          className="mt-1 size-4 accent-primary"
                          checked={chosen.includes(person.accountId)}
                          disabled={inBlock}
                          onChange={() => toggle(person.accountId)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">
                            {person.fullName ?? t('org.noName')}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {inBlock
                              ? t('orgUnits.alreadyHere')
                              : [
                                  person.position && names.position(person.position),
                                  person.pssiName && names.subdivision(person.pssiName),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                          </span>
                        </span>
                      </label>
                    )
                  })
                )}
              </div>
            </>
          ) : null}
          {update.error ?? add.error ? (
            <p role="alert" className="text-sm text-destructive">
              {(update.error ?? add.error)?.message}
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2">
          {!wholeScope && chosen.length > 0 ? (
            <span className="mr-auto text-xs text-muted-foreground">
              {t('orgUnits.chosenCount', { count: chosen.length })}
            </span>
          ) : null}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button type="button" disabled={!valid || pending} onClick={submit}>
            {pending ? t('common.saving') : t('orgUnits.addSubmit')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
