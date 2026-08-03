import { Send } from 'lucide-react'
import { Button } from '@/shared/ui'
import { useTelegramBot } from '@/entities/telegram'

// Кнопка «открыть бота». Стоит везде, где Telegram можно задать или изменить:
// сам хэндл человек вводит руками, но чат с ботом (без него не приходят
// напоминания) появляется только после «Старт» в самом боте — руками из
// интерфейса его не создать.
//
// Пока ссылка не пришла или бот не настроен, кнопки нет: вести на
// `t.me/undefined` хуже, чем не показывать ничего.
export function ConnectTelegramButton({
  label = 'Открыть бота',
  className,
}: {
  label?: string
  className?: string
}) {
  const { data } = useTelegramBot()
  if (!data?.link) return null

  return (
    <Button
      asChild
      type="button"
      variant="outline"
      size="sm"
      className={className}
    >
      <a href={data.link} target="_blank" rel="noopener noreferrer">
        <Send className="size-4" />
        {label}
      </a>
    </Button>
  )
}
