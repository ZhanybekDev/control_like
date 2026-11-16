import { Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'
import { useMyTelegramLink, useTelegramBot } from '@/entities/telegram'

// Кнопка «открыть бота». Стоит везде, где Telegram можно задать или изменить:
// сам хэндл человек вводит руками, но чат с ботом (без него не приходят
// напоминания) появляется только после «Старт» в самом боте — руками из
// интерфейса его не создать.
//
// `personal` — ссылка для СЕБЯ: в ней токен, и бот, получив «Старт», сразу
// понимает, кого привязывать, ничего не переспрашивая. Без флага кнопка ведёт
// на голого бота — это случай «перешлите ссылку сотруднику», где токен был бы
// чужим ключом к вашему профилю.
//
// Пока ссылка не пришла или бот не настроен, кнопки нет: вести на
// `t.me/undefined` хуже, чем не показывать ничего.
export function ConnectTelegramButton({
  label,
  personal = false,
  className,
}: {
  label?: string
  personal?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const shared = useTelegramBot()
  const mine = useMyTelegramLink(personal)
  const link = personal ? mine.data?.link : shared.data?.link

  if (!link) return null

  return (
    <Button
      asChild
      type="button"
      variant="outline"
      size="sm"
      className={className}
    >
      <a href={link} target="_blank" rel="noopener noreferrer">
        <Send className="size-4" />
        {label ?? t('fields.openBot')}
      </a>
    </Button>
  )
}
