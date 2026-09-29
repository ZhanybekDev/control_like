import { useTranslation } from 'react-i18next'
import { cn, toDisplayDate } from '@/shared/lib'
import type { MyDaySlot, MyDayState } from '../model/types'

// Ключи перевода, а не подписи: таблица объявлена вне компонента, где `t()`
// ещё нет.
const STATE_TITLE_KEYS: Record<MyDayState, string> = {
  reported: 'activity.state.reported',
  missing: 'activity.state.missing',
}

/**
 * Содержимое строки своего дня: дата, «вых.», состояние справа. Обёртку —
 * кнопку на сайте, ссылку в Mini App — даёт вызывающий: строка одна, а
 * выбирают день по-разному.
 */
export function DaySlotLabel({ slot }: { slot: MyDaySlot }) {
  const { t } = useTranslation()
  return (
    <>
      <span
        className={cn('font-medium', slot.isWeekend && 'text-muted-foreground')}
      >
        {toDisplayDate(slot.date)}
      </span>
      {slot.isWeekend && (
        <span className="text-xs text-muted-foreground">
          {t('activity.weekendShort')}
        </span>
      )}
      <span
        className={cn(
          'ml-auto text-xs',
          // Красным только «нет КПД» в будний день: в выходной это обычное
          // дело, а не повод пугать.
          slot.state === 'missing' && !slot.isWeekend
            ? 'text-destructive'
            : 'text-muted-foreground',
        )}
      >
        {t(STATE_TITLE_KEYS[slot.state])}
      </span>
    </>
  )
}
