import { useState } from 'react'
import { Loader2, RotateCcw, TriangleAlert } from 'lucide-react'
import { Badge, Button, TimePicker } from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import {
  useMailingSchedules,
  useResetSchedule,
  useSaveSchedule,
  type MailingScheduleRow,
} from '@/entities/mailing'

/**
 * Время одной рассылки.
 *
 * Черновик — состояние строки, а не всей вкладки: администратор меняет время
 * одному письму за раз, и общее состояние означало бы, что «Отмена» в одном
 * откатывает соседние.
 */
function ScheduleCard({ row }: { row: MailingScheduleRow }) {
  const canManage = useHasPermission('mailings.manage')
  const save = useSaveSchedule()
  const reset = useResetSchedule()
  const [draft, setDraft] = useState(row.sendAt)

  const dirty = draft !== row.sendAt
  const error = save.error?.message ?? reset.error?.message ?? null

  return (
    <li className="space-y-3 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{row.name}</span>
        {row.custom ? <Badge variant="outline">Изменено</Badge> : null}
      </div>
      <p className="text-xs leading-snug text-muted-foreground">{row.hint}</p>

      <div className="flex flex-wrap items-center gap-3">
        <TimePicker
          value={draft}
          ariaLabel={`Время отправки: ${row.name}`}
          onChange={setDraft}
        />
        <span className="text-xs text-muted-foreground">По времени Бишкека</span>
      </div>

      {error ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate({ mailing: row.mailing, sendAt: draft })}
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Сохранить
          </Button>
          {dirty ? (
            <Button size="sm" variant="ghost" onClick={() => setDraft(row.sendAt)}>
              Отмена
            </Button>
          ) : null}
          {row.custom ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={reset.isPending}
              onClick={() => reset.mutate(row.mailing)}
            >
              <RotateCcw className="size-4" />
              Вернуть исходное
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

export function ScheduleTab() {
  const schedules = useMailingSchedules()

  if (schedules.isLoading) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Загружаем расписание…
      </div>
    )
  }

  if (schedules.isError) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {schedules.error.message}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Во сколько система сама отправляет письма. Если поставить время, которое
        сегодня уже прошло, письмо уйдёт ближайшей минутой — и больше сегодня не
        повторится.
      </p>
      {/* Напоминания о приходе и завершении дня сюда не попадают намеренно:
          у них время своё в каждом подразделении и живёт в «Графиках смен»,
          рядом с началом смены, от которого считается флаг «опоздание». */}
      <p className="max-w-2xl rounded-lg border border-border bg-muted/40 p-3 text-sm">
        Время напоминаний «отметьте приход» и «завершите день» — в разделе
        «Конфигурация», плитка «Графики смен»: там оно своё у каждого
        подразделения.
      </p>
      <ul className="space-y-3">
        {(schedules.data ?? []).map((row) => (
          // Ключ по коду И признаку правки: после «Вернуть исходное» строка
          // пересоздаётся, и черновик начинается с времени из каталога.
          <ScheduleCard
            key={`${row.mailing}:${String(row.custom)}`}
            row={row}
          />
        ))}
      </ul>
    </div>
  )
}
