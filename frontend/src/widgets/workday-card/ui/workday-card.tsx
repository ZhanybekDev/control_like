import { useState, type FormEvent } from 'react'
import { CalendarCheck, CheckCircle2, Clock, Loader2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Textarea,
} from '@/shared/ui'
import { APP_TIME_ZONE, toDisplayDate } from '@/shared/lib'
import {
  useCheckin,
  useCheckout,
  useMyDay,
  type MyShift,
} from '@/entities/attendance'

// Зеркало MIN_REPORT_LENGTH на сервере: кнопка гаснет до запроса, но решает
// всё равно он — короткий КПД отклоняется тем же правилом и в Telegram.
const MIN_REPORT_LENGTH = 30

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
 * Отмечаться можно один раз в сутки — это держит уникальный индекс в базе, а
 * карточка лишь показывает, на каком шаге человек находится. Состояния те же,
 * что в Telegram: два набора разъехались бы, и сайт говорил бы «день отмечен»,
 * пока бот просит КПД.
 */
export function WorkdayCard() {
  const day = useMyDay()
  const checkin = useCheckin()
  const checkout = useCheckout()
  const [report, setReport] = useState('')

  const failure = day.error ?? checkin.error ?? checkout.error
  const reportTooShort = report.trim().length < MIN_REPORT_LENGTH
  const busy = checkin.isPending || checkout.isPending

  function onSubmitReport(event: FormEvent): void {
    event.preventDefault()
    if (reportTooShort || busy) return
    checkout.mutate(report.trim(), { onSuccess: () => setReport('') })
  }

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
              Отметиться можно один раз в сутки.
            </p>
            <Button
              disabled={busy}
              onClick={() => checkin.mutate()}
              className="w-full"
            >
              {checkin.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Clock className="size-4" />
              )}
              Отметить приход
            </Button>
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
            <form onSubmit={onSubmitReport} className="space-y-2">
              <Textarea
                aria-label="КПД за день"
                value={report}
                onChange={(event) => setReport(event.target.value)}
                placeholder="Что сделал сегодня, что осталось на завтра, что мешало"
                rows={3}
              />
              <Button
                type="submit"
                disabled={reportTooShort || busy}
                className="w-full"
              >
                {checkout.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Завершить день
              </Button>
              {reportTooShort ? (
                <p className="text-xs text-muted-foreground">
                  Опишите день хотя бы в {MIN_REPORT_LENGTH} символах.
                </p>
              ) : null}
            </form>
          </>
        ) : null}

        {day.data?.screen === 'awaiting_report' && day.data.shift ? (
          <>
            <p className="text-sm text-muted-foreground">
              Смена за {toDisplayDate(day.data.shift.workDate)} закрылась
              автоматически. Остался КПД.
            </p>
            <ShiftFacts shift={day.data.shift} />
            <form onSubmit={onSubmitReport} className="space-y-2">
              <Textarea
                aria-label="КПД за день"
                value={report}
                onChange={(event) => setReport(event.target.value)}
                placeholder="Что сделал в тот день"
                rows={3}
              />
              <Button
                type="submit"
                disabled={reportTooShort || busy}
                className="w-full"
              >
                {checkout.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Оставить КПД
              </Button>
              {reportTooShort ? (
                <p className="text-xs text-muted-foreground">
                  Опишите день хотя бы в {MIN_REPORT_LENGTH} символах.
                </p>
              ) : null}
            </form>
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

// Сегодняшний день в зоне приложения, `YYYY-MM-DD`. `toISOString()` здесь
// запрещён: это UTC, и первые шесть часов бишкекских суток он отдаёт вчера.
function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
  }).format(new Date())
}
