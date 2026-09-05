import { Link } from 'react-router-dom'
import { CaptureCheckinDialog } from '@/features/capture-checkin'
import {
  CalendarCheck,
  CheckCircle2,
  Loader2,
  PenLine,
  TriangleAlert,
} from 'lucide-react'
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/shared/ui'
import { APP_TIME_ZONE, toDisplayDate } from '@/shared/lib'
import { useMyDay, type MyShift } from '@/entities/attendance'

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

function ShiftFacts({ shift }: { shift: MyShift }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <Line label="Приход" value={shift.checkinTime} />
      {shift.checkoutTime === null ? (
        <Line label="На смене" value={shift.duration} />
      ) : (
        <>
          <Line label="Уход" value={shift.checkoutTime} />
          <Line label="Всего" value={shift.duration} />
        </>
      )}
    </div>
  )
}

/**
 * Свой рабочий день на главной.
 *
 * Карточка отвечает за приход и за текущее состояние дня. Написание КПД живёт в
 * разделе «КПД»: там сотрудник видит все свои дни и может править прошлые, а на
 * посадочной странице для этого нет ни места, ни повода — отчёт пишут раз в
 * день, а Главную открывают постоянно.
 *
 * Отмечаться можно один раз в сутки — это держит уникальный индекс в базе.
 * Состояния те же, что в Telegram: два набора разъехались бы, и сайт говорил бы
 * «день отмечен», пока бот просит КПД.
 */
export function WorkdayCard() {
  const day = useMyDay()
  const failure = day.error

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarCheck className="size-4" />
          Мой рабочий день
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {day.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Загружаю…
          </p>
        ) : null}

        {failure ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {failure.message}
          </p>
        ) : null}

        {day.data?.screen === 'checkin' ? (
          <>
            <p className="text-sm text-muted-foreground">
              Приход подтверждается кадром с камеры. Отметиться можно один раз в
              сутки.
            </p>
            {/* Камера живёт внутри диалога: на Главной она спрашивала бы
                разрешение у каждого, кто просто открыл страницу. */}
            <CaptureCheckinDialog />
          </>
        ) : null}

        {day.data?.screen === 'open' && day.data.shift ? (
          <>
            {/* Смена может быть и вчерашней, если автозакрытие не отработало
                ночью. Тогда дату надо назвать: иначе «смена идёт» выглядит как
                ошибка приложения. */}
            {day.data.shift.workDate !== todayIso() ? (
              <p className="text-sm text-destructive">
                Не завершена смена за {toDisplayDate(day.data.shift.workDate)}.
                Завершите её — и сможете отметить сегодняшний день.
              </p>
            ) : null}
            <ShiftFacts shift={day.data.shift} />
            <WriteKpdLink label="Завершить день" />
          </>
        ) : null}

        {day.data?.screen === 'awaiting_report' && day.data.shift ? (
          <>
            <p className="text-sm text-muted-foreground">
              Смена за {toDisplayDate(day.data.shift.workDate)} закрылась
              автоматически. Остался КПД.
            </p>
            <ShiftFacts shift={day.data.shift} />
            <WriteKpdLink label="Написать КПД" />
          </>
        ) : null}

        {day.data?.screen === 'done' && day.data.shift ? (
          <>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-primary" />
              День отмечен. Следующая отметка завтра.
            </p>
            <ShiftFacts shift={day.data.shift} />
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}

/**
 * Написание КПД живёт в разделе — карточка только ведёт туда.
 *
 * Вкладка указана явно: у того, кто видит чужие отчёты, раздел открывается на
 * общей ленте, и без `?tab=mine` кнопка приводила бы его туда, где своего
 * отчёта написать нельзя.
 */
function WriteKpdLink({ label }: { label: string }) {
  return (
    <Button asChild className="w-full">
      <Link to="/activity?tab=mine">
        <PenLine className="size-4" />
        {label}
      </Link>
    </Button>
  )
}

// Сегодняшний день в зоне приложения, `YYYY-MM-DD`. `toISOString()` здесь
// запрещён: это UTC, и первые шесть часов бишкекских суток он отдаёт вчера.
function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
  }).format(new Date())
}
