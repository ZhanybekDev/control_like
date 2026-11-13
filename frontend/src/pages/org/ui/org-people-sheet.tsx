import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, X } from 'lucide-react'
import { AccountAvatar } from '@/entities/account'
import {
  useOrgCandidates,
  useOrgPeople,
  useOrgUnits,
  useRemoveOrgUnitMember,
  useUpdateOrgUnit,
  type OrgPeopleTarget,
  type OrgPerson,
  type OrgUnitPerson,
} from '@/entities/org'
import { AddToUnitDialog } from './add-to-unit-dialog'
import { CENTRAL_OFFICE } from './constants'
import {
  Button,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/shared/ui'

/** Что открыто: люди блока, люди ПССИ или сотрудники ЦА без блока. */
export type PeopleView =
  | { mode: 'target'; target: OrgPeopleTarget; title: string; editable: boolean }
  | { mode: 'unassigned'; title: string }

/**
 * Люди по нажатию на блок схемы. Сама схема — названия подразделений;
 * кто в них стоит — здесь.
 *
 * Сверху — состав блока: «все с должностью …», «всё подразделение …»; их
 * убирает `configuration.manage`. «Добавить в блок» — должность или
 * подразделение целиком либо конкретные люди (`accounts.manage`). У каждого
 * человека — почему он в блоке; добавленного поимённо можно убрать.
 * «Без блока» — сотрудники Центрального аппарата, не попавшие ни в один блок.
 */
export function OrgPeopleSheet({
  view,
  canAssign,
  canCompose = false,
  onClose,
}: {
  view: PeopleView | null
  canAssign: boolean
  canCompose?: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const target = view?.mode === 'target' ? view.target : null
  const unitId =
    view?.mode === 'target' && view.editable && target?.kind === 'unit'
      ? target.id
      : null
  const people = useOrgPeople(target)
  const candidates = useOrgCandidates(canAssign && view?.mode === 'unassigned')
  const units = useOrgUnits()
  const unit =
    unitId === null ? null : (units.data?.find((u) => u.id === unitId) ?? null)
  const remove = useRemoveOrgUnitMember()
  const update = useUpdateOrgUnit()
  const [adding, setAdding] = useState(false)

  const list: (OrgPerson & Partial<OrgUnitPerson>)[] | undefined =
    view?.mode === 'unassigned'
      ? candidates.data?.filter(
          (person) =>
            person.pssiName === CENTRAL_OFFICE && person.unitIds.length === 0,
        )
      : people.data
  const isPending =
    view?.mode === 'unassigned' ? candidates.isPending : people.isPending
  const error = view?.mode === 'unassigned' ? candidates.error : people.error

  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('ru')
    if (needle === '' || list === undefined) return list ?? []
    return list.filter((person) =>
      [person.fullName, person.position, person.pssiName]
        .filter((value): value is string => value !== null)
        .some((value) => value.toLocaleLowerCase('ru').includes(needle)),
    )
  }, [list, query])

  const mutationError = remove.error ?? update.error

  return (
    <Sheet
      open={view !== null}
      onOpenChange={(open) => {
        if (!open) {
          setQuery('')
          remove.reset()
          update.reset()
          onClose()
        }
      }}
    >
      <SheetContent className="flex flex-col gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{view?.title}</SheetTitle>
          <SheetDescription>
            {t('orgUnits.people', { count: list?.length ?? 0 })}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
          {unit !== null ? (
            <section aria-label={t('orgUnits.composition')} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{t('orgUnits.composition')}</p>
                {canCompose || canAssign ? (
                  <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                    <Plus />
                    {t('orgUnits.addToBlock')}
                  </Button>
                ) : null}
              </div>
              {unit.positions.length + unit.subdivisions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('orgUnits.compositionEmpty')}
                </p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {[
                    ...unit.positions.map((name) => ({ kind: 'position' as const, name })),
                    ...unit.subdivisions.map((name) => ({ kind: 'subdivision' as const, name })),
                  ].map((source) => {
                    const label =
                      source.kind === 'position'
                        ? t('orgUnits.compositionPosition', { name: source.name })
                        : t('orgUnits.compositionSubdivision', { name: source.name })
                    return (
                      <li
                        key={`${source.kind}:${source.name}`}
                        className="flex max-w-full items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs"
                      >
                        <span className="min-w-0 break-words">{label}</span>
                        {canCompose ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-6 shrink-0"
                            aria-label={t('orgUnits.removeSource', { name: label })}
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate(
                                source.kind === 'position'
                                  ? {
                                      id: unit.id,
                                      positions: unit.positions.filter((n) => n !== source.name),
                                    }
                                  : {
                                      id: unit.id,
                                      subdivisions: unit.subdivisions.filter((n) => n !== source.name),
                                    },
                                // Состав сменился — список людей тоже.
                                { onSuccess: () => void people.refetch() },
                              )
                            }
                          >
                            <X />
                          </Button>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          ) : null}
          {(list?.length ?? 0) > 8 ? (
            <Input
              aria-label={t('orgUnits.search')}
              placeholder={t('orgUnits.search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          ) : null}
          {mutationError ? (
            <p role="alert" className="text-sm text-destructive">
              {mutationError.message}
            </p>
          ) : null}
          {isPending ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-destructive">
              {error.message}
            </p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {query.trim() === ''
                ? t('orgUnits.peopleEmpty')
                : t('orgUnits.nothingFound')}
            </p>
          ) : (
            <ul
              aria-label={view?.title}
              className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1"
            >
              {shown.map((person) => (
                <li
                  key={person.accountId}
                  className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/50"
                >
                  <AccountAvatar
                    account={{
                      id: person.accountId,
                      hasAvatar: person.hasAvatar,
                      updatedAt: person.updatedAt,
                      fullName: person.fullName,
                      username: null,
                    }}
                    className="size-9"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {person.fullName ?? t('org.noName')}
                    </p>
                    {person.position || person.pssiName ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {[person.position, person.pssiName]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    ) : null}
                    {unitId !== null ? (
                      <p className="text-xs text-primary">
                        {[
                          person.byPosition ? t('orgUnits.byPosition') : null,
                          person.bySubdivision ? t('orgUnits.bySubdivision') : null,
                          person.pinned ? t('orgUnits.byName') : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    ) : null}
                  </div>
                  {canAssign && unitId !== null && person.pinned ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('orgUnits.removePerson', {
                        name: person.fullName ?? '',
                      })}
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate({ unitId, accountId: person.accountId })
                      }
                    >
                      <X />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
        {unit !== null ? (
          <AddToUnitDialog
            key={unit.id}
            unit={unit}
            open={adding}
            onOpenChange={setAdding}
            canCompose={canCompose}
            canPick={canAssign}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
