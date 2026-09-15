import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useOrgTree } from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import { PageContainer } from '@/shared/ui'
import { HrTree } from './hr-tree'
import { KpdTree } from './kpd-tree'
import { OnboardingTree } from './onboarding-tree'
import { OrgViewPicker, type OrgViewOption } from './view-picker'

const DEFAULT_VIEW = 'structure'

type OrgViewId = 'structure' | 'hr' | 'kpd'

/**
 * Оргструктура — три взгляда на одно дерево.
 *
 * «Структура» открыта всем: по ней в организации ориентируются. «Кадры» и
 * «КПД» показываются по правам — это удобство, а не защита: без права сервер
 * всё равно откажет, но вид, который заведомо ничего не покажет, только сбивает
 * с толку.
 *
 * Дерево для первых двух видов грузится здесь одним запросом: людей десятки, и
 * ленивая подгрузка добавила бы запросов, а не сняла их. КПД грузит уровни сам
 * — там к каждому узлу ещё и метрики, поэтому дерево целиком ему не нужно и не
 * запрашивается.
 *
 * Вид живёт в адресе, как на странице КПД: ссылкой на «Кадры» можно
 * поделиться, и она откроется тем, чем названа.
 */
export function OrgPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()

  const canManage = useHasPermission('org.manage')
  const seesMetrics = useHasPermission('org.view')

  const views = useMemo<OrgViewOption<OrgViewId>[]>(() => {
    const list: OrgViewOption<OrgViewId>[] = [
      {
        id: 'structure',
        label: t('org.views.structure'),
        hint: t('org.views.structureHint'),
      },
    ]
    if (canManage) {
      list.push({
        id: 'hr',
        label: t('org.views.hr'),
        hint: t('org.views.hrHint'),
      })
    }
    if (seesMetrics) {
      list.push({
        id: 'kpd',
        label: t('org.views.kpd'),
        hint: t('org.views.kpdHint'),
      })
    }
    return list
  }, [canManage, seesMetrics, t])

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

  const {
    data: nodes,
    isPending,
    error,
  } = useOrgTree(view === 'structure' || view === 'hr')

  const wholeTree = isPending ? (
    <div className="flex justify-center py-12">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  ) : error ? (
    <p className="text-sm text-destructive">{error.message}</p>
  ) : view === 'hr' ? (
    <HrTree nodes={nodes ?? []} />
  ) : (
    <OnboardingTree nodes={nodes ?? []} />
  )

  return (
    <PageContainer
      title={t('org.title')}
      description={t('org.subtitle')}
      // Выбирать не из чего, когда вид один: сотруднику без прав панель
      // предложила бы ровно то, что он и так видит.
      actions={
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
      }
    >
      {view === 'kpd' ? <KpdTree /> : wholeTree}
    </PageContainer>
  )
}
