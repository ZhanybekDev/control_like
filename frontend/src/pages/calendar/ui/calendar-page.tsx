import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banknote, Loader2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  PageContainer,
  Tabs,
  TabsContent,
} from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import { FundPanel } from '@/widgets/fund-status'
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
  useDirectory,
  useMyAccount,
  type DirectoryEntry,
  type CalendarScope,
} from '@/entities/account'
import { useNameLabels } from '@/entities/config-option'

const MONTHS_IN_YEAR = 12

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

// Сам календарь. Отделён от загрузки, чтобы получать уже известный scope —
// иначе пришлось бы протаскивать «ПССИ ещё не знаем» через все расчёты.
function CalendarBoard({
  accounts,
  scope,
}: {
  accounts: DirectoryEntry[]
  scope: CalendarScope
}) {
  const [view, setView] = useState<CalendarView>('month')
  const [cursor, setCursor] = useState<Cursor>({
    year: scope.today.year,
    month: scope.today.month,
  })
  const [viewing, setViewing] = useState<DirectoryEntry | null>(null)

  const eventsByDay = useMemo(
    () => birthdaysByDay(accounts, cursor.year, scope),
    [accounts, cursor.year, scope],
  )
  const monthEvents = useMemo(
    () => monthBirthdays(accounts, cursor.year, cursor.month, scope),
    [accounts, cursor.year, cursor.month, scope],
  )
  const counts = useMemo(
    () => birthdayCountsByMonth(accounts, cursor.year, scope),
    [accounts, cursor.year, scope],
  )
  const daysWithEvents = useMemo(
    () => birthdayDaysByMonth(accounts, cursor.year, scope),
    [accounts, cursor.year, scope],
  )

  return (
    <>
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
                today={scope.today}
                eventsByDay={eventsByDay}
                onPrev={() => setCursor((current) => shiftMonth(current, -1))}
                onNext={() => setCursor((current) => shiftMonth(current, 1))}
                onToday={() =>
                  setCursor({
                    year: scope.today.year,
                    month: scope.today.month,
                  })
                }
                onSelectAccount={setViewing}
              />
            </TabsContent>

            <TabsContent value="year">
              <YearGrid
                year={cursor.year}
                today={scope.today}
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
    </>
  )
}

// Сбор на дни рождения — рядом с самими днями рождения. Кнопка в шапке
// календаря, видна только с правом `fund.view`: календарь открыт всем, а сбор —
// нет.
function FundButton() {
  const { t } = useTranslation()
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Banknote />
          {t('fund.title')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('fund.title')}</DialogTitle>
          <DialogDescription>{t('fund.hint')}</DialogDescription>
        </DialogHeader>
        <FundPanel />
      </DialogContent>
    </Dialog>
  )
}

export function CalendarPage() {
  const { t } = useTranslation()
  const names = useNameLabels()
  // Во всех состояниях страницы: служебный логин без ПССИ календаря не видит,
  // но сбором управлять обязан.
  const actions = useHasPermission('fund.view') ? <FundButton /> : undefined
  // Момент запуска страницы фиксируется один раз: иначе «сегодня» поехало бы
  // при каждой перерисовке.
  const today = useMemo(() => todayInAppZone(new Date()), [])

  const accountsQuery = useDirectory()
  const myAccountQuery = useMyAccount()

  // ПССИ смотрящего задаёт, чей это календарь. Пока профиль не загружен или
  // логин не привязан к сотруднику — подразделение неизвестно.
  const pssiName = myAccountQuery.data?.pssiName ?? null
  const scope = useMemo<CalendarScope | null>(
    () => (pssiName === null ? null : { today, pssiName }),
    [today, pssiName],
  )

  if (accountsQuery.isPending || myAccountQuery.isPending) {
    return (
      <PageContainer title={t('nav.calendar')} actions={actions}>
        <div className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
        </div>
      </PageContainer>
    )
  }

  if (accountsQuery.isError || myAccountQuery.isError) {
    return (
      <PageContainer title={t('nav.calendar')} actions={actions}>
        <div className="flex items-center gap-2 py-8 text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {t('calendar.loadFailed')}
        </div>
      </PageContainer>
    )
  }

  // Логин без привязанного аккаунта (например, служебный admin) не относится
  // ни к одному ПССИ — показывать ему чужой календарь неправильно, а угадывать
  // подразделение нечем.
  if (scope === null) {
    return (
      <PageContainer title={t('nav.calendar')} actions={actions}>
        <p className="py-8 text-muted-foreground">
          {t('calendar.noPssi')}{' '}
          <Link to="/profile" className="font-medium text-primary hover:underline">
            {t('calendar.openProfile')}
          </Link>
          {t('calendar.noPssiTail')}
        </p>
      </PageContainer>
    )
  }

  return (
    <PageContainer
      title={t('nav.calendar')}
      description={t('calendar.subtitle', { pssiName: scope.pssiName && names.subdivision(scope.pssiName) })}
      actions={actions}
    >
      <CalendarBoard accounts={accountsQuery.data} scope={scope} />
    </PageContainer>
  )
}
