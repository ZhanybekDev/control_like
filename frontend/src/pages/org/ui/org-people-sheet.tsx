import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, X } from 'lucide-react'
import { AccountAvatar } from '@/entities/account'
import {
  useAddOrgUnitMembers,
  useOrgCandidates,
  useOrgPeople,
  useRemoveOrgUnitMember,
  type OrgPeopleTarget,
  type OrgPerson,
} from '@/entities/org'
import {
  Button,
  Input,
  SearchableSelect,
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
 * Люди стоят в блоке по должности — переносить их не нужно. С правом
 * `accounts.manage` можно закрепить человека вручную — это исключение для
 * должности, которая есть у нескольких блоков (два зама), — и открепить
 * закреплённого. Список «без блока» показывает, почему человек не встал:
 * его должности нет ни у одного блока или она спорная.
 */
export function OrgPeopleSheet({
  view,
  canAssign,
  onClose,
}: {
  view: PeopleView | null
  canAssign: boolean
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
  const candidates = useOrgCandidates(
    canAssign && (view?.mode === 'unassigned' || unitId !== null),
  )
  const add = useAddOrgUnitMembers()
  const remove = useRemoveOrgUnitMember()

  const list: (OrgPerson & { titleUnits?: number })[] | undefined =
    view?.mode === 'unassigned'
      ? candidates.data?.filter((person) => person.orgUnitId === null)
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

  const addOptions = useMemo(
    () =>
      (candidates.data ?? [])
        .filter((person) => person.orgUnitId !== unitId)
        .map((person) => ({
          value: String(person.accountId),
          label: person.fullName ?? t('org.noName'),
          hint: [
            person.position,
            person.orgUnitName === null
              ? t('orgUnits.noUnit')
              : t('orgUnits.nowIn', { name: person.orgUnitName }),
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    [candidates.data, unitId, t],
  )

  const mutationError = add.error ?? remove.error

  return (
    <Sheet
      open={view !== null}
      onOpenChange={(open) => {
        if (!open) {
          setQuery('')
          add.reset()
          remove.reset()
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
          {canAssign && unitId !== null ? (
            <p className="text-xs text-muted-foreground">
              {t('orgUnits.pinHint')}
            </p>
          ) : null}
          {canAssign && unitId !== null ? (
            <SearchableSelect
              value=""
              onChange={(value) =>
                add.mutate({ unitId, accountIds: [Number(value)] })
              }
              options={addOptions}
              placeholder={t('orgUnits.pinPerson')}
              ariaLabel={t('orgUnits.pinPerson')}
              loading={candidates.isPending || add.isPending}
              wrapLabels
            />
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
                    {person.pinned ? (
                      <p className="text-xs text-primary">
                        {t('orgUnits.pinned')}
                      </p>
                    ) : null}
                    {person.titleUnits !== undefined ? (
                      <p className="text-xs text-amber-500">
                        {person.titleUnits === 0
                          ? t('orgUnits.reasonNoBlock')
                          : t('orgUnits.reasonShared')}
                      </p>
                    ) : null}
                  </div>
                  {canAssign && unitId !== null && person.pinned ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('orgUnits.unpinPerson', {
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
      </SheetContent>
    </Sheet>
  )
}
