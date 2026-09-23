import { AtSign, Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn, instagramProfileUrl, telegramChatUrl } from '@/shared/lib'

/**
 * Имя пользователя, открывающее его профиль.
 *
 * Общая часть у двух ссылок ниже: прочитав `@asylttnn`, человек всё равно идёт
 * его искать — руками, в другом приложении. Без имени остаётся тире, а не
 * пустая ссылка: у части перенесённых из кадрового списка записей имени нет.
 */
function HandleLink({
  handle,
  url,
  title,
  icon,
  className,
}: {
  handle: string | null | undefined
  url: string | null
  title: string
  icon: React.ReactNode
  className?: string
}) {
  if (url === null || handle === null || handle === undefined) {
    return <span className={className}>—</span>
  }

  return (
    <a
      href={url}
      target="_blank"
      // `noreferrer` вместе с `noopener`: чужая вкладка не должна получить ни
      // ссылку на нашу страницу, ни адрес, с которого пришли.
      rel="noopener noreferrer"
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 underline-offset-4 hover:underline',
        className,
      )}
      // Ссылка живёт внутри карточки, у которой есть свой обработчик нажатия.
      onClick={(event) => event.stopPropagation()}
    >
      {icon}
      {handle.replace(/^@+/, '')}
    </a>
  )
}

export function InstagramLink({
  username,
  className,
}: {
  username: string | null | undefined
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <HandleLink
      handle={username}
      url={instagramProfileUrl(username)}
      title={t('ui.instagram.open')}
      className={className}
      // `AtSign`, а не значок Instagram: набор иконок проекта брендовые убрал,
      // и собачку он же обозначает Instagram на «Мониторинге» и в заявках.
      icon={<AtSign className="size-3.5 shrink-0 text-pink-500" aria-hidden />}
    />
  )
}

export function TelegramLink({
  username,
  className,
}: {
  username: string | null | undefined
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <HandleLink
      handle={username}
      url={telegramChatUrl(username)}
      title={t('ui.telegram.write')}
      className={className}
      icon={<Send className="size-3.5 shrink-0 text-sky-500" aria-hidden />}
    />
  )
}
