import { TabsList, TabsTrigger } from '@/shared/ui'

export type CalendarView = 'month' | 'year'

// Только триггеры: сам <Tabs> и его <TabsContent> живут на странице, иначе
// Radix не связал бы вкладки с панелями и aria-controls указывал бы в никуда.
export function ViewSwitch() {
  return (
    <TabsList>
      <TabsTrigger value="month">Месяц</TabsTrigger>
      <TabsTrigger value="year">Год</TabsTrigger>
    </TabsList>
  )
}
