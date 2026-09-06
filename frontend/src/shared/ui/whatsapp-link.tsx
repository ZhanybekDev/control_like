import { MessageCircle } from 'lucide-react'
import { cn, whatsappChatUrl } from '@/shared/lib'
import { useTranslation } from 'react-i18next'

/**
 * Номер телефона, открывающий чат в WhatsApp.
 *
 * Номер в этой системе и есть WhatsApp — по нему уходили напоминания, пока их
 * не перевели на Telegram, и звонить сотруднику всё равно идут туда же. Клик по
 * номеру экономит копирование в другое приложение.
 *
 * Без номера остаётся тире, а не пустая ссылка: у части перенесённых из
 * кадрового списка записей телефона нет вовсе.
 */
export function WhatsappLink({
  phone,
  className,
}: {
  phone: string | null | undefined
  className?: string
}) {
  const { t } = useTranslation()
  const url = whatsappChatUrl(phone)
  if (url === null) return <span className={className}>—</span>

  return (
    <a
      href={url}
      target="_blank"
      // `noreferrer` вместе с `noopener`: чужая вкладка не должна получить ни
      // ссылку на нашу страницу, ни адрес, с которого пришли.
      rel="noopener noreferrer"
      title={t('ui.whatsapp.write')}
      className={cn(
        'inline-flex items-center gap-1.5 tabular-nums underline-offset-4 hover:underline',
        className,
      )}
      // Клик по номеру внутри строки таблицы не должен заодно открывать
      // карточку сотрудника: у строки свой обработчик.
      onClick={(event) => event.stopPropagation()}
    >
      <MessageCircle className="size-3.5 shrink-0 text-emerald-500" aria-hidden />
      {phone}
    </a>
  )
}
