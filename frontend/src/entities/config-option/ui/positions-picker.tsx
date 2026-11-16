import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button, SearchableSelect } from '@/shared/ui'
import { useConfigOptions } from '../model/queries'
import { useNameLabels } from '../model/localized-names'

/**
 * Несколько должностей из справочника «Конфигурация → Должность»: выбранные
 * — плашками с крестиком, новая — из списка с поиском.
 *
 * `hintOf` — подпись к должности в списке (например, «уже у блока …»),
 * `warningOf` — пометка на выбранной плашке.
 */
export function PositionsPicker({
  id,
  value,
  onChange,
  placeholder,
  hintOf,
  warningOf,
}: {
  id?: string
  value: readonly string[]
  onChange: (next: string[]) => void
  placeholder: string
  hintOf?: (title: string) => string | undefined
  warningOf?: (title: string) => string | undefined
}) {
  const { t } = useTranslation()
  const { data: options, isPending } = useConfigOptions()
  const names = useNameLabels()

  const choices = useMemo(
    () =>
      (options ?? [])
        .filter(
          (option) =>
            option.category === 'position' && !value.includes(option.value),
        )
        .map((option) => ({
          value: option.value,
          label: names.position(option.value),
          hint: hintOf?.(option.value),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ru')),
    [options, value, hintOf, names],
  )

  return (
    <div className="space-y-2">
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((title) => {
            const warning = warningOf?.(title)
            return (
              <li
                key={title}
                className="flex max-w-full items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs"
              >
                <span className="min-w-0 break-words">
                  {names.position(title)}
                  {warning ? (
                    <span className="text-amber-500">
                      {' · '}
                      {warning}
                    </span>
                  ) : null}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6 shrink-0"
                  aria-label={t('positionsPicker.remove', { title: names.position(title) })}
                  onClick={() =>
                    onChange(value.filter((selected) => selected !== title))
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
        onChange={(title) => onChange([...value, title])}
        options={choices}
        placeholder={placeholder}
        ariaLabel={placeholder}
        loading={isPending}
        wrapLabels
      />
    </div>
  )
}
