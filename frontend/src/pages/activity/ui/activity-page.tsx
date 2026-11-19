import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import {
  MonthPicker,
  PageContainer,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  currentMonthValue,
} from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import { DayTab } from './day-tab'
import { MonthSummaryTab } from './month-summary-tab'
import { MyKpdTab } from './my-kpd-tab'
import { VisitsMapTab } from './visits-map-tab'

type ActivityTab = 'days' | 'month' | 'map' | 'mine'

/**
 * КПД — отчёты сотрудников о рабочем дне.
 *
 * Раздел отвечает на разные вопросы, и потому разделён на вкладки. «Сводка за
 * месяц» — вопрос кадровика: кто в принципе пишет отчёты. «По дням» —
 * руководителя: что команда написала за конкретный день. «Карта выездов» —
 * где за день снимали видеоотчёты; она по праву раздела «Видеоотчёты»: на ней
 * GPS и видео сотрудников, а видеть КПД не значит видеть, где люди были.
 *
 * Месяц живёт здесь, а не внутри вкладок: он общий для «По дням», «Сводки» и
 * своего КПД. Два независимых состояния означали бы, что человек переключил
 * месяц, ушёл на соседнюю вкладку и видит другой период, не понимая почему. У
 * карты свой день, и месяц в шапке на ней скрыт.
 *
 * Адрес остался `/activity`: просили сменить название раздела, а не ссылку, которой уже
 * пользуются.
 */
export function ActivityPage() {
  const { t } = useTranslation()
  const [month, setMonth] = useState(currentMonthValue())
  const seesEveryone = useHasPermission('kpd.view')
  const seesVisits = useHasPermission('videoReports.view')

  // Вкладка живёт в адресе: карточка рабочего дня ведёт сюда ссылкой
  // `/activity?tab=mine`, и без этого человек попадал бы в общую ленту, где
  // своего отчёта написать негде.
  const [params, setParams] = useSearchParams()

  // Без прав раздел показывает ТОЛЬКО свои отчёты, и вкладок в нём нет:
  // выбирать не из чего, а пустая вкладка «сводка» намекала бы на существование
  // чужих данных, которых человеку не покажут.
  if (!seesEveryone && !seesVisits) {
    return (
      <PageContainer
        title={t('activity.title')}
        description={t('activity.subtitleMine')}
        actions={<MonthPicker value={month} onChange={setMonth} />}
      >
        <MyKpdTab month={month} />
      </PageContainer>
    )
  }

  const tabs: ActivityTab[] = [
    ...(seesEveryone ? (['days', 'month'] as const) : []),
    ...(seesVisits ? (['map'] as const) : []),
    'mine',
  ]
  // Вкладка из адреса, на которую нет права, — первая доступная, а не пустая.
  const requested = params.get('tab')
  const tab = tabs.find((candidate) => candidate === requested) ?? tabs[0]

  return (
    <PageContainer
      title={t('activity.title')}
      // Подзаголовок не обещает чужих отчётов тому, кто их не видит.
      description={seesEveryone ? t('activity.subtitle') : t('activity.subtitleMine')}
      actions={tab === 'map' ? undefined : <MonthPicker value={month} onChange={setMonth} />}
    >
      <Tabs
        value={tab}
        onValueChange={(next) =>
          setParams(next === tabs[0] ? {} : { tab: next }, { replace: true })
        }
      >
        <TabsList className="mb-4">
          {seesEveryone ? (
            <>
              <TabsTrigger value="days">{t('activity.tabs.days')}</TabsTrigger>
              <TabsTrigger value="month">{t('activity.tabs.month')}</TabsTrigger>
            </>
          ) : null}
          {seesVisits ? <TabsTrigger value="map">{t('activity.tabs.map')}</TabsTrigger> : null}
          {/* Свой КПД нужен и тому, кто видит чужие: он такой же сотрудник и
              так же отмечает день. Без этой вкладки «Завершить день» с главной
              приводило администратора в общую ленту, где писать негде, и
              единственным способом сдать отчёт оставался бот. */}
          <TabsTrigger value="mine">{t('activity.tabs.mine')}</TabsTrigger>
        </TabsList>
        {seesEveryone ? (
          <>
            <TabsContent value="days">
              <DayTab month={month} />
            </TabsContent>
            <TabsContent value="month">
              <MonthSummaryTab month={month} />
            </TabsContent>
          </>
        ) : null}
        {seesVisits ? (
          <TabsContent value="map">
            <VisitsMapTab />
          </TabsContent>
        ) : null}
        <TabsContent value="mine">
          <MyKpdTab month={month} />
        </TabsContent>
      </Tabs>
    </PageContainer>
  )
}
