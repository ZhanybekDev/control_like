import { useState } from 'react'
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

/**
 * КПД — отчёты сотрудников о рабочем дне.
 *
 * Раздел отвечает на два разных вопроса, и потому разделён на вкладки. «Сводка за
 * месяц» — вопрос кадровика: кто в принципе пишет отчёты. Вторая точка зрения —
 * ежедневная, руководителя: что команда написала за конкретный день.
 *
 * Месяц живёт здесь, а не внутри вкладок: он общий для обеих. Два независимых состояния
 * означали бы, что человек переключил месяц, ушёл на соседнюю вкладку и видит другой
 * период, не понимая почему.
 *
 * Адрес остался `/activity`: просили сменить название раздела, а не ссылку, которой уже
 * пользуются.
 */
export function ActivityPage() {
  const [month, setMonth] = useState(currentMonthValue())
  const seesEveryone = useHasPermission('attendance.view')

  // Вкладка живёт в адресе: карточка рабочего дня ведёт сюда ссылкой
  // `/activity?tab=mine`, и без этого человек попадал бы в общую ленту, где
  // своего отчёта написать негде.
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'days'

  // Без права раздел показывает ТОЛЬКО свои отчёты, и вкладок в нём нет:
  // выбирать не из чего, а пустая вкладка «сводка» намекала бы на существование
  // чужих данных, которых человеку не покажут.
  if (!seesEveryone) {
    return (
      <PageContainer
        title="КПД"
        description="Свои отчёты о рабочем дне: что сделано за каждый день."
        actions={<MonthPicker value={month} onChange={setMonth} />}
      >
        <MyKpdTab month={month} />
      </PageContainer>
    )
  }

  return (
    <PageContainer
      title="КПД"
      description="Отчёты о рабочем дне: что сделано и кто не написал."
      actions={<MonthPicker value={month} onChange={setMonth} />}
    >
      <Tabs
        value={tab}
        onValueChange={(next) =>
          setParams(next === 'days' ? {} : { tab: next }, { replace: true })
        }
      >
        <TabsList className="mb-4">
          <TabsTrigger value="days">По дням</TabsTrigger>
          <TabsTrigger value="month">Сводка за месяц</TabsTrigger>
          {/* Свой КПД нужен и тому, кто видит чужие: он такой же сотрудник и
              так же отмечает день. Без этой вкладки «Завершить день» с главной
              приводило администратора в общую ленту, где писать негде, и
              единственным способом сдать отчёт оставался бот. */}
          <TabsTrigger value="mine">Мой КПД</TabsTrigger>
        </TabsList>
        <TabsContent value="days">
          <DayTab month={month} />
        </TabsContent>
        <TabsContent value="month">
          <MonthSummaryTab month={month} />
        </TabsContent>
        <TabsContent value="mine">
          <MyKpdTab month={month} />
        </TabsContent>
      </Tabs>
    </PageContainer>
  )
}
