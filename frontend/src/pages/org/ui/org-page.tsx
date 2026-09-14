import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useOrgTree } from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import {
  PageContainer,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'
import { HrTree } from './hr-tree'
import { MonitorTree } from './monitor-tree'
import { OnboardingTree } from './onboarding-tree'

/**
 * Оргструктура — три взгляда на одно дерево.
 *
 * «Структура» открыта всем: по ней в организации ориентируются. «Кадры» и
 * «Мониторинг задач» показываются по правам — это удобство, а не защита: без
 * права сервер всё равно откажет, но вкладка, которая заведомо ничего не
 * покажет, только сбивает с толку.
 *
 * Дерево для первых двух вкладок грузится здесь одним запросом: людей десятки,
 * и ленивая подгрузка добавила бы запросов, а не сняла их. Мониторинг грузит
 * уровни сам — там к каждому узлу ещё и метрики.
 *
 * Вкладка живёт в адресе, как на странице КПД: ссылкой на «Кадры» можно
 * поделиться, и она откроется тем, чем названа.
 */
export function OrgPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'structure'

  const canManage = useHasPermission('org.manage')
  const seesMetrics = useHasPermission('org.view')

  const { data: nodes, isPending, error } = useOrgTree()

  const structure = isPending ? (
    <div className="flex justify-center py-12">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  ) : error ? (
    <p className="text-sm text-destructive">{error.message}</p>
  ) : null

  return (
    <PageContainer title={t('org.title')} description={t('org.subtitle')}>
      <Tabs
        value={tab}
        onValueChange={(next) =>
          setParams(next === 'structure' ? {} : { tab: next }, { replace: true })
        }
      >
        <TabsList className="mb-4">
          <TabsTrigger value="structure">{t('org.tabs.structure')}</TabsTrigger>
          {canManage ? (
            <TabsTrigger value="hr">{t('org.tabs.hr')}</TabsTrigger>
          ) : null}
          {seesMetrics ? (
            <TabsTrigger value="monitor">{t('org.tabs.monitor')}</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="structure">
          {structure ?? <OnboardingTree nodes={nodes ?? []} />}
        </TabsContent>

        {canManage ? (
          <TabsContent value="hr">
            {structure ?? <HrTree nodes={nodes ?? []} />}
          </TabsContent>
        ) : null}

        {seesMetrics ? (
          <TabsContent value="monitor">
            <MonitorTree />
          </TabsContent>
        ) : null}
      </Tabs>
    </PageContainer>
  )
}
