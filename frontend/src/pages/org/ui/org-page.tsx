import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Loader2, Plus } from 'lucide-react'
import { useOrgTree } from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import { AddPositionDialog } from '@/features/manage-positions'
import {
  Button,
  MonthPicker,
  PageContainer,
  currentMonthValue,
} from '@/shared/ui'
import { SubdivisionsGraph } from './subdivisions-graph'
import { KpdTree } from './kpd-tree'
import { StructureTree } from './structure-tree'
import { OrgViewPicker, type OrgViewOption } from './view-picker'

const DEFAULT_VIEW = 'structure'

type OrgViewId = 'structure' | 'kpd' | 'subdivisions'

/**
 * Оргструктура — два взгляда на одно дерево.
 *
 * «Структура» открыта всем: по ней в организации ориентируются, а править её
 * может тот, у кого есть право `org.manage`, — прямо там же, отдельного вида
 * «для кадров» нет. «КПД» показывается по праву `org.view` — это удобство, а
 * не защита: без права сервер всё равно откажет, но вид, который заведомо
 * ничего не покажет, только сбивает с толку.
 *
 * Дерево для структуры грузится здесь одним запросом: людей десятки, и
 * ленивая подгрузка добавила бы запросов, а не сняла их. КПД грузит уровни сам
 * — там к каждому узлу ещё и метрики, поэтому дерево целиком ему не нужно и не
 * запрашивается.
 *
 * Вид живёт в адресе, как на странице КПД: ссылкой на «КПД» можно
 * поделиться, и она откроется тем, чем названа.
 *
 * Всё, что относится к странице, а не к узлу дерева, — в заголовке, одной
 * строкой с выбором вида: месяц у КПД и «Добавить должность» у структуры.
 * Отдельная строка над деревом под одну кнопку читалась как второй заголовок
 * (замечание владельца). Поэтому месяц и открытие диалога живут здесь, а
 * контейнеры получают их пропсами.
 */
export function OrgPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()

  const canManage = useHasPermission('org.manage')
  const seesMetrics = useHasPermission('org.view')
  const [month, setMonth] = useState(currentMonthValue())
  const [adding, setAdding] = useState(false)

  const views = useMemo<OrgViewOption<OrgViewId>[]>(() => {
    const list: OrgViewOption<OrgViewId>[] = [
      {
        id: 'structure',
        label: t('org.views.structure'),
        hint: t('org.views.structureHint'),
      },
    ]
    if (seesMetrics) {
      list.push({
        id: 'kpd',
        label: t('org.views.kpd'),
        hint: t('org.views.kpdHint'),
      })
    }
    list.push({ id: 'subdivisions', label: t('subdivisions.title'), hint: t('subdivisions.viewHint') })
    return list
  }, [seesMetrics, t])

  /**
   * Что показываем. Незнакомое или недоступное значение в адресе — структура.
   *
   * Это не подстановка умолчания вместо ошибки: адрес приходит извне и может
   * быть чем угодно — старой ссылкой, опечаткой, видом, право на который сняли.
   * Пустая страница на такую ссылку выглядела бы поломкой, а показать нечего
   * ровно потому, что показывать и не разрешено.
   */
  const asked = params.get('view')
  const view: OrgViewId =
    views.find((option) => option.id === asked)?.id ?? DEFAULT_VIEW

  const { data: nodes, isPending, error } = useOrgTree(view === 'structure')

  const wholeTree = isPending ? (
    <div className="flex justify-center py-12">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  ) : error ? (
    <p className="text-sm text-destructive">{error.message}</p>
  ) : (
    <StructureTree nodes={nodes ?? []} />
  )

  // Вакантную должность заводят из структуры: КПД про людей и задачи, и
  // кнопка там звала бы в другой вид.
  const canAdd = view === 'structure' && canManage

  const monthControl =
    view === 'kpd' ? <MonthPicker value={month} onChange={setMonth} /> : null
  const addControl = canAdd ? (
    <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
      <Plus />
      {t('addPosition.action')}
    </Button>
  ) : null
  // Выбирать не из чего, когда вид один: сотруднику без прав панель
  // предложила бы ровно то, что он и так видит.
  const viewControl =
    views.length > 1 ? (
      <OrgViewPicker
        views={views}
        value={view}
        onChange={(next) =>
          setParams(next === DEFAULT_VIEW ? {} : { view: next }, {
            replace: true,
          })
        }
      />
    ) : null
  const hasControls =
    monthControl !== null || addControl !== null || viewControl !== null

  return (
    <PageContainer
      title={t('org.title')}
      description={t('org.subtitle')}
      actions={
        hasControls ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {monthControl}
            {addControl}
            {viewControl}
          </div>
        ) : null
      }
    >
      {view === 'subdivisions' ? <SubdivisionsGraph /> : view === 'kpd' ? <KpdTree month={month} /> : wholeTree}

      {canAdd ? (
        <AddPositionDialog
          nodes={nodes ?? []}
          open={adding}
          onOpenChange={setAdding}
        />
      ) : null}
    </PageContainer>
  )
}
