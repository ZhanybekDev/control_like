import { TabsList, TabsTrigger } from '@/shared/ui'
import { useTranslation } from 'react-i18next'

export type CalendarView = 'month' | 'year'

// Только триггеры: сам <Tabs> и его <TabsContent> живут на странице, иначе
// Radix не связал бы вкладки с панелями и aria-controls указывал бы в никуда.
export function ViewSwitch() {
  const { t } = useTranslation()
  return (
    <TabsList>
      <TabsTrigger value="month">{t('calendar.mesyac')}</TabsTrigger>
      <TabsTrigger value="year">{t('calendar.god')}</TabsTrigger>
    </TabsList>
  )
}
