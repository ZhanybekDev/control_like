import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { localizedName, PositionsPicker, TranslationFields, useConfigOptions, useNameLabels } from '@/entities/config-option'
import {
  descendantsOf,
  useCreateOrgUnit,
  useUpdateOrgUnit,
  type OrgUnit,
} from '@/entities/org'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  SearchableSelect,
  Textarea,
  useToast,
} from '@/shared/ui'

const TOP = 'top'

/**
 * Новый блок или правка блока: название, функциональные обязанности,
 * должности, вид, кому подчиняется, штат.
 *
 * Должности — из «Конфигурации»: сотрудник с такой должностью стоит в блоке
 * сам. Должность, которая уже есть у другого блока, помечается: люди с ней
 * будут в обоих. Название — свободный текст с подсказками
 * (названий управлений и отделов в справочнике нет). Вышестоящим нельзя
 * выбрать сам блок, блоки под ним и территориальные ПССИ.
 */
export function UnitDialog({
  units,
  unit,
  parentId,
  open,
  onOpenChange,
}: {
  units: readonly OrgUnit[]
  /** `null` — новый блок. */
  unit: OrgUnit | null
  /** Для нового блока — под кем он появится. */
  parentId: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const { toast } = useToast()
  const create = useCreateOrgUnit()
  const update = useUpdateOrgUnit()
  const mutation = unit === null ? create : update
  const { data: options } = useConfigOptions()

  const [name, setName] = useState(unit?.name ?? '')
  const [kind, setKind] = useState<'leadership' | 'unit'>(
    unit?.kind === 'leadership' ? 'leadership' : 'unit',
  )
  const [parent, setParent] = useState(() => {
    const initial = unit === null ? parentId : unit.parentId
    return initial === null ? TOP : String(initial)
  })
  const [quota, setQuota] = useState(
    unit?.staffQuota == null ? '' : String(unit.staffQuota),
  )
  const [positions, setPositions] = useState<string[]>(unit?.positions ?? [])
  const [duties, setDuties] = useState(unit?.duties ?? '')
  const [labelRu, setLabelRu] = useState(unit?.labelRu ?? '')
  const [labelKy, setLabelKy] = useState(unit?.labelKy ?? '')

  /** Чьи ещё эти должности — люди с общей должностью будут в обоих блоках. */
  const owners = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const other of units) {
      if (other.id === unit?.id) continue
      for (const title of other.positions) {
        map.set(title, [...(map.get(title) ?? []), localizedName(other.name, other, names.language)])
      }
    }
    return map
  }, [units, unit, names])
  const takenBy = (title: string): string | undefined =>
    owners.has(title)
      ? t('orgUnits.positionTaken', { names: owners.get(title)!.join(', ') })
      : undefined

  const suggestions = useMemo(
    () =>
      [...new Set((options ?? []).map((option) => option.value))].sort(
        (a, b) => a.localeCompare(b, 'ru'),
      ),
    [options],
  )
  const parentOptions = useMemo(() => {
    const forbidden =
      unit === null ? new Set<number>() : descendantsOf(units, unit.id)
    return [
      { value: TOP, label: t('orgUnits.top') },
      ...units
        .filter(
          (candidate) =>
            candidate.kind !== 'territorial' && !forbidden.has(candidate.id),
        )
        .map((candidate) => ({
          value: String(candidate.id),
          label: localizedName(candidate.name, candidate, names.language),
        })),
    ]
  }, [unit, units, t, names])

  const isTerritorial = unit?.kind === 'territorial'
  const quotaValue = quota.trim() === '' ? null : Number(quota)
  const valid =
    name.trim() !== '' &&
    (quotaValue === null || (Number.isInteger(quotaValue) && quotaValue >= 0))

  const submit = (): void => {
    if (!valid) return
    const payload = {
      name: name.trim(),
      parentId: parent === TOP ? null : Number(parent),
      staffQuota: quotaValue,
      duties: duties.trim() === '' ? null : duties.trim(),
      labelRu: labelRu.trim() || null,
      labelKy: labelKy.trim() || null,
      ...(isTerritorial ? {} : { kind, positions }),
    }
    const onSuccess = () => {
      toast({ title: t('orgUnits.saved') })
      onOpenChange(false)
    }
    if (unit === null) {
      create.mutate({ ...payload, kind, positions }, { onSuccess })
    }
    else update.mutate({ id: unit.id, ...payload }, { onSuccess })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {unit === null ? t('orgUnits.addTitle') : t('orgUnits.editTitle')}
          </DialogTitle>
          <DialogDescription>{t('orgUnits.dialogDescription')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="org-unit-name">{t('orgUnits.name')}</Label>
            <Input
              id="org-unit-name"
              list="org-unit-suggestions"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('orgUnits.namePlaceholder')}
              maxLength={200}
            />
            <datalist id="org-unit-suggestions">
              {suggestions.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          </div>
          <TranslationFields
            labelRu={labelRu}
            labelKy={labelKy}
            onLabelRuChange={setLabelRu}
            onLabelKyChange={setLabelKy}
          />
          <div className="space-y-2">
            <Label htmlFor="org-unit-duties">{t('orgUnits.duties')}</Label>
            <Textarea
              id="org-unit-duties"
              value={duties}
              onChange={(event) => setDuties(event.target.value)}
              placeholder={t('orgUnits.dutiesPlaceholder')}
              maxLength={5000}
              rows={4}
            />
          </div>
          {isTerritorial ? null : (
            <div className="space-y-2">
              <Label htmlFor="org-unit-positions">
                {t('orgUnits.positions')}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t('orgUnits.positionsHint')}
              </p>
              <PositionsPicker
                id="org-unit-positions"
                value={positions}
                onChange={setPositions}
                placeholder={t('orgUnits.addPosition')}
                hintOf={takenBy}
                warningOf={(title) =>
                  owners.has(title) ? t('orgUnits.positionShared') : undefined
                }
              />
            </div>
          )}
          {isTerritorial ? null : (
            <div className="space-y-2">
              <Label htmlFor="org-unit-kind">{t('orgUnits.kind')}</Label>
              <SearchableSelect
                id="org-unit-kind"
                value={kind}
                onChange={(value) => setKind(value as 'leadership' | 'unit')}
                options={[
                  { value: 'unit', label: t('orgUnits.kindUnit') },
                  {
                    value: 'leadership',
                    label: t('orgUnits.kindLeadership'),
                    hint: t('orgUnits.kindLeadershipHint'),
                  },
                ]}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="org-unit-parent">{t('orgUnits.parent')}</Label>
            <SearchableSelect
              id="org-unit-parent"
              value={parent}
              onChange={setParent}
              options={parentOptions}
              wrapLabels
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-unit-quota">{t('orgUnits.quota')}</Label>
            <Input
              id="org-unit-quota"
              inputMode="numeric"
              value={quota}
              onChange={(event) =>
                setQuota(event.target.value.replace(/\D/g, ''))
              }
              placeholder={t('orgUnits.quotaPlaceholder')}
            />
          </div>
          {mutation.error ? (
            <p role="alert" className="text-sm text-destructive">
              {mutation.error.message}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!valid || mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
