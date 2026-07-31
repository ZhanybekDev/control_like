import { useMemo, useState } from 'react'
import { Loader2, TriangleAlert } from 'lucide-react'
import { PageContainer, Tabs, TabsContent } from '@/shared/ui'
import {
  MonthGrid,
  MonthPanel,
  ViewSwitch,
  YearGrid,
  type CalendarView,
} from '@/widgets/birthday-calendar'
import { AccountDetailsDialog } from '@/features/account-details'
import {
  birthdayCountsByMonth,
  birthdayDaysByMonth,
  birthdaysByDay,
  monthBirthdays,
  todayInAppZone,
  useAccounts,
  type Account,
} from '@/entities/account'

const MONTHS_IN_YEAR = 12

// Пустой список — вход для расчётов, пока данные не пришли. Сама сетка в этот
// момент не рендерится: ниже стоят явные ветки загрузки и ошибки.
const NO_ACCOUNTS: Account[] = []

interface Cursor {
  year: number
  month: number
}

// Сдвиг месяца через сквозной индекс: декабрь → январь меняет и год.
function shiftMonth(cursor: Cursor, delta: number): Cursor {
  const index = cursor.year * MONTHS_IN_YEAR + (cursor.month - 1) + delta
  return {
    year: Math.floor(index / MONTHS_IN_YEAR),
    month: (index % MONTHS_IN_YEAR) + 1,
  }
}

export function CalendarPage() {
  // Момент запуска страницы фиксируется один раз: иначе «сегодня» поехало бы
  // при каждой перерисовке.
  const today = useMemo(() => todayInAppZone(new Date()), [])
  const [view, setView] = useState<CalendarView>('month')
  const [cursor, setCursor] = useState<Cursor>({
    year: today.year,
    month: today.month,
  })
  const [viewing, setViewing] = useState<Account | null>(null)

  const accountsQuery = useAccounts()

  const accounts = accountsQuery.data ?? NO_ACCOUNTS

  const eventsByDay = useMemo(
    () => birthdaysByDay(accounts, cursor.year, today),
    [accounts, cursor.year, today],
  )
  const monthEvents = useMemo(
    () => monthBirthdays(accounts, cursor.year, cursor.month, today),
    [accounts, cursor.year, cursor.month, today],
  )
  const counts = useMemo(
    () => birthdayCountsByMonth(accounts, cursor.year, today),
    [accounts, cursor.year, today],
  )
  const daysWithEvents = useMemo(
    () => birthdayDaysByMonth(accounts, cursor.year, today),
    [accounts, cursor.year, today],
  )
  if (accountsQuery.isPending) {
    return (
      <PageContainer title="Календарь">
        <div className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Загрузка…
        </div>
      </PageContainer>
    )
  }

  if (accountsQuery.isError) {
    return (
      <PageContainer title="Календарь">
        <div className="flex items-center gap-2 py-8 text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          Не удалось загрузить список сотрудников.
        </div>
      </PageContainer>
    )
  }

  return (
    <PageContainer
      title="Календарь"
      description="Дни рождения сотрудников центрального аппарата."
    >
      <Tabs
        value={view}
        onValueChange={(value) => setView(value as CalendarView)}
      >
        <ViewSwitch />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div>
            <TabsContent value="month">
              <MonthGrid
                year={cursor.year}
                month={cursor.month}
                today={today}
                eventsByDay={eventsByDay}
                onPrev={() => setCursor((current) => shiftMonth(current, -1))}
                onNext={() => setCursor((current) => shiftMonth(current, 1))}
                onToday={() =>
                  setCursor({ year: today.year, month: today.month })
                }
                onSelectAccount={setViewing}
              />
            </TabsContent>

            <TabsContent value="year">
              <YearGrid
                year={cursor.year}
                today={today}
                counts={counts}
                daysWithEvents={daysWithEvents}
                onPrevYear={() =>
                  setCursor((current) => ({
                    ...current,
                    year: current.year - 1,
                  }))
                }
                onNextYear={() =>
                  setCursor((current) => ({
                    ...current,
                    year: current.year + 1,
                  }))
                }
                onSelectMonth={(month) => {
                  setCursor((current) => ({ ...current, month }))
                  setView('month')
                }}
              />
            </TabsContent>
          </div>

          {/* Вне TabsContent — панель показывает выбранный месяц в обоих
              режимах и обновляется при клике по месяцу в виде «Год». */}
          <MonthPanel
            month={cursor.month}
            events={monthEvents}
            onSelectAccount={setViewing}
          />
        </div>
      </Tabs>

      <AccountDetailsDialog
        account={viewing}
        open={viewing !== null}
        onOpenChange={(open) => {
          if (!open) setViewing(null)
        }}
      />
    </PageContainer>
  )
}
