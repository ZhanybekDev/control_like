import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Pencil, Plus, X } from 'lucide-react'
import { AccountAvatar } from '@/entities/account'
import { useNameLabels } from '@/entities/config-option'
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
import { OrgPersonDialog } from './org-person-dialog'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
} from '@/shared/ui'

/** Что открыто: люди блока, люди ПССИ или сотрудники ЦА без блока. */
export type PeopleView =
  | { mode: 'target'; target: OrgPeopleTarget; title: string; editable: boolean }
  | { mode: 'unassigned'; title: string }

/**
 * Люди по нажатию на блок схемы — модальным окном по центру. Сама схема —
 * названия подразделений; кто в них стоит — здесь.
 *
 * Первым — функциональные обязанности блока: чем занимается подразделение.
 * `configuration.manage` правит их прямо тут (или в окне блока).
 *
 * Сверху — состав блока: «все с должностью …», «всё подразделение …»; их
 * убирает `configuration.manage`. «Добавить в блок» — должность или
 * подразделение целиком либо конкретные люди (`accounts.manage`). У каждого
 * человека — почему он в блоке; добавленного поимённо можно убрать.
 * «Без блока» — сотрудники Центрального аппарата, не попавшие ни в один блок.
 *
 * Нажатие на человека открывает его карточку поверх окна: публичную — всем,
 * полную — с `accounts.view` (см. `OrgPersonDialog`).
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
  const names = useNameLabels()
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
  /** Правка обязанностей: черновик текста; `null` — не правим. */
  const [dutiesDraft, setDutiesDraft] = useState<string | null>(null)
  /**
   * Чья карточка поверх окна. Id не обнуляется при закрытии: иначе во время
   * анимации закрытия карточка мелькнула бы пустой шапкой.
   */
  const [viewingId, setViewingId] = useState<number | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)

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
      [
        person.fullName,
        person.position,
        person.position && names.position(person.position),
        person.pssiName,
        person.pssiName && names.subdivision(person.pssiName),
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLocaleLowerCase('ru').includes(needle)),
    )
  }, [list, query, names])

  const mutationError = remove.error ?? update.error

  return (
    <Dialog
      open={view !== null}
      onOpenChange={(open) => {
        if (!open) {
          setQuery('')
          setDutiesDraft(null)
          setProfileOpen(false)
          remove.reset()
          update.reset()
          onClose()
        }
      }}
    >
      <DialogContent className="flex max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl flex-col gap-4">
        <DialogHeader className="pr-6">
          <DialogTitle className="break-words leading-snug">{view?.title}</DialogTitle>
          <DialogDescription>
            {t('orgUnits.people', { count: list?.length ?? 0 })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          {unit !== null ? (
            <section aria-label={t('orgUnits.duties')} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{t('orgUnits.duties')}</p>
                {canCompose && dutiesDraft === null ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={t('orgUnits.editDuties')}
                    onClick={() => setDutiesDraft(unit.duties ?? '')}
                  >
                    <Pencil />
                  </Button>
                ) : null}
              </div>
              {dutiesDraft !== null ? (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const text = dutiesDraft.trim()
                    update.mutate(
                      { id: unit.id, duties: text === '' ? null : text },
                      { onSuccess: () => setDutiesDraft(null) },
                    )
                  }}
                >
                  <Textarea
                    aria-label={t('orgUnits.duties')}
                    value={dutiesDraft}
                    onChange={(event) => setDutiesDraft(event.target.value)}
                    placeholder={t('orgUnits.dutiesPlaceholder')}
                    maxLength={5000}
                    rows={6}
                    autoFocus
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDutiesDraft(null)}
                    >
                      {t('common.cancel')}
                    </Button>
                    <Button type="submit" size="sm" disabled={update.isPending}>
                      {update.isPending ? t('common.saving') : t('common.save')}
                    </Button>
                  </div>
                </form>
              ) : unit.duties ? (
                <p className="max-h-48 overflow-y-auto whitespace-pre-line break-words rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                  {unit.duties}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('orgUnits.dutiesEmpty')}
                </p>
              )}
            </section>
          ) : null}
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
                        ? t('orgUnits.compositionPosition', { name: names.position(source.name) })
                        : t('orgUnits.compositionSubdivision', { name: names.subdivision(source.name) })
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
                  <button
                    type="button"
                    aria-label={t('orgUnits.openProfile', {
                      name: person.fullName ?? t('org.noName'),
                    })}
                    onClick={() => {
                      setViewingId(person.accountId)
                      setProfileOpen(true)
                    }}
                    className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-md p-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
                    <span className="block min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {person.fullName ?? t('org.noName')}
                      </span>
                      {person.position || person.pssiName ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {[
                            person.position && names.position(person.position),
                            person.pssiName && names.subdivision(person.pssiName),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      ) : null}
                      {unitId !== null ? (
                        <span className="block text-xs text-primary">
                          {[
                            person.byPosition ? t('orgUnits.byPosition') : null,
                            person.bySubdivision ? t('orgUnits.bySubdivision') : null,
                            person.pinned ? t('orgUnits.byName') : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      ) : null}
                    </span>
                  </button>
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
        <OrgPersonDialog
          accountId={viewingId}
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
