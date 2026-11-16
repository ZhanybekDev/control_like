import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { useNoticeCandidates } from '@/entities/mandatory-notice'
import { Button, SearchableSelect } from '@/shared/ui'
import { useNameLabels } from '@/entities/config-option'

/**
 * Получатели поимённо: выбранные — плашками с крестиком, новый — из списка с
 * поиском. В списке только те, кому уведомление дойдёт: действующие
 * сотрудники с логином на сайте.
 */
export function PeoplePicker({
  id,
  value,
  onChange,
}: {
  id?: string
  value: readonly number[]
  onChange: (next: number[]) => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const { data: candidates, isPending } = useNoticeCandidates()
  const placeholder = t('notices.create.addPerson')

  const byId = useMemo(
    () => new Map((candidates ?? []).map((person) => [person.accountId, person])),
    [candidates],
  )
  const choices = useMemo(
    () =>
      (candidates ?? [])
        .filter((person) => !value.includes(person.accountId))
        .map((person) => ({
          value: String(person.accountId),
          label: person.fullName ?? t('org.noName'),
          hint: [person.pssiName, person.position].filter(Boolean).join(' · '),
        })),
    [candidates, value, t],
  )

  return (
    <div className="space-y-2">
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((accountId) => {
            const person = byId.get(accountId)
            const name = person?.fullName ?? t('org.noName')
            return (
              <li
                key={accountId}
                className="flex max-w-full items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs"
              >
                <span className="min-w-0 break-words">
                  {name}
                  {person?.pssiName ? (
                    <span className="text-muted-foreground">
                      {' · '}
                      {names.subdivision(person.pssiName)}
                    </span>
                  ) : null}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6 shrink-0"
                  aria-label={t('notices.create.removePerson', { name })}
                  onClick={() =>
                    onChange(value.filter((selected) => selected !== accountId))
                  }
                >
                  <X />
                </Button>
              </li>
            )
          })}
        </ul>
      ) : null}
      <SearchableSelect
        id={id}
        value=""
        onChange={(picked) => onChange([...value, Number(picked)])}
        options={choices}
        placeholder={placeholder}
        ariaLabel={placeholder}
        loading={isPending}
        wrapLabels
      />
    </div>
  )
}
