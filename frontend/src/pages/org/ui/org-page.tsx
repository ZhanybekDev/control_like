import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Plus, UserRoundX } from 'lucide-react'
import { useOrgCandidates } from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import { Button, PageContainer } from '@/shared/ui'
import { CENTRAL_OFFICE } from './constants'
import { OrgPeopleSheet, type PeopleView } from './org-people-sheet'
import { SubdivisionsGraph } from './subdivisions-graph'
import { UnitChart, type UnitEditing } from './unit-chart'
import { OrgViewPicker, type OrgViewOption } from './view-picker'

const DEFAULT_VIEW = 'structure'

type OrgViewId = 'structure' | 'subdivisions'

/**
 * Оргструктура: блоки-подразделения сверху вниз, как схема в приказе, и
 * подразделения из «Конфигурации».
 *
 * Прежние деревья — должностей (с видом «КПД» и оповещением) и ролей — сняты
 * (решение владельца, 2026-11-11): структура рисует подразделения, роль
 * отвечает за доступы, должность — за штат.
 *
 * В заголовке — то, что относится к странице: «Добавить блок»
 * (`configuration.manage`) и «Без блока» — сотрудники ЦА, которых ещё не
 * посадили в блоки (`accounts.manage`).
 *
 * Вид живёт в адресе (`?view=`); незнакомое значение — структура: адрес
 * приходит извне и может быть старой ссылкой на «КПД».
 */
export function OrgPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const canManage = useHasPermission('configuration.manage')
  const canAssign = useHasPermission('accounts.manage')
  const [editing, setEditing] = useState<UnitEditing | null>(null)
  const [unassigned, setUnassigned] = useState<PeopleView | null>(null)

  const views = useMemo<OrgViewOption<OrgViewId>[]>(
    () => [
      {
        id: 'structure',
        label: t('org.views.structure'),
        hint: t('org.views.structureHint'),
      },
      {
        id: 'subdivisions',
        label: t('subdivisions.title'),
        hint: t('subdivisions.viewHint'),
      },
    ],
    [t],
  )

  const asked = params.get('view')
  const view: OrgViewId =
    views.find((option) => option.id === asked)?.id ?? DEFAULT_VIEW
  const onStructure = view === 'structure'

  const candidates = useOrgCandidates(onStructure && canAssign)
  const unplaced =
    candidates.data?.filter(
      (person) => person.pssiName === CENTRAL_OFFICE && person.unitIds.length === 0,
    ).length ?? 0

  return (
    <PageContainer
      title={t('org.title')}
      description={t('org.subtitle')}
      actions={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onStructure && canAssign && unplaced > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setUnassigned({
                  mode: 'unassigned',
                  title: t('orgUnits.unassignedTitle'),
                })
              }
            >
              <UserRoundX />
              {t('orgUnits.unassigned', { count: unplaced })}
            </Button>
          ) : null}
          {onStructure && canManage ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing({ unit: null, parentId: null })}
            >
              <Plus />
              {t('orgUnits.add')}
            </Button>
          ) : null}
          <OrgViewPicker
            views={views}
            value={view}
            onChange={(next) =>
              setParams(next === DEFAULT_VIEW ? {} : { view: next }, {
                replace: true,
              })
            }
          />
        </div>
      }
    >
      {view === 'subdivisions' ? (
        <SubdivisionsGraph />
      ) : (
        <UnitChart editing={editing} onEditingChange={setEditing} />
      )}
      <OrgPeopleSheet
        view={unassigned}
        canAssign={canAssign}
        onClose={() => setUnassigned(null)}
      />
    </PageContainer>
  )
}
