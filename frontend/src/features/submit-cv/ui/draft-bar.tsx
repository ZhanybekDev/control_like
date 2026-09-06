import { CloudOff, Save, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'

// "Сегодня в 14:05" for a draft saved today, "04.08 в 14:05" otherwise — a
// candidate coming back the next day should see which day they left off on.
function formatSavedAt(timestamp: number, now = new Date()): string {
  const saved = new Date(timestamp)
  const time = saved.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  })
  const sameDay = saved.toDateString() === now.toDateString()
  if (sameDay) return `сегодня в ${time}`
  const day = saved.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
  })
  return `${day} в ${time}`
}

// Tells the candidate their answers survive a reload, and gives them a way to
// wipe them — the page is public and may be filled in on a shared computer.
export function DraftBar({
  savedAt,
  unavailable,
  onClear,
}: {
  savedAt: number | null
  unavailable: boolean
  onClear: () => void
}) {
  const { t } = useTranslation()
  if (unavailable) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
        <CloudOff className="size-4 shrink-0" />
        {t('cvForm.brauzerZablokirovalHranilischeOtvety')}
      </p>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-2">
        <Save className="size-4 shrink-0" />
        {savedAt === null
          ? 'Ответы сохраняются в этом браузере — страницу можно перезагрузить.'
          : `Черновик сохранён ${formatSavedAt(savedAt)} — страницу можно перезагрузить.`}
      </span>
      {savedAt === null ? null : (
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          <Trash2 />
          {t('cvForm.ochistitChernovik')}
        </Button>
      )}
    </div>
  )
}
