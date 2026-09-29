import { useTranslation } from 'react-i18next'
import { Copy, Forward, X } from 'lucide-react'
import { Button } from '@/shared/ui'

/**
 * Поверх поля ввода, пока выбраны сообщения: сколько, скопировать, переслать.
 * Занимает ровно его место — высоту задаёт поле под ним.
 */
export function SelectionBar({
  count,
  onCopy,
  onForward,
  onCancel,
}: {
  count: number
  onCopy: () => void
  onForward: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="absolute inset-0 flex items-center gap-2 border-t border-border/70 bg-background px-3">
      <Button variant="ghost" size="icon" aria-label={t('chat.selection.cancel')} onClick={onCancel}>
        <X />
      </Button>
      <p className="min-w-0 flex-1 truncate text-sm font-medium" aria-live="polite">
        {t('chat.selection.count', { count })}
      </p>
      {/* Выбранное удалили, пока оно было отмечено, — копировать и пересылать нечего. */}
      <Button variant="outline" size="sm" onClick={onCopy} disabled={count === 0}>
        <Copy />
        {t('chat.selection.copy')}
      </Button>
      <Button size="sm" onClick={onForward} disabled={count === 0}>
        <Forward />
        {t('chat.forward')}
      </Button>
    </div>
  )
}
