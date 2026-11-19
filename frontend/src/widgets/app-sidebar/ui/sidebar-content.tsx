import {
  Activity,
  BellRing,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FileSignature,
  Network,
  Home,
  Info,
  MessagesSquare,
  Send,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import { useChatMe, useRooms } from '@/entities/chat'
import { useCurrentUser } from '@/entities/session'
import type { Permission } from '@/shared/model'

// `end` marks routes that must match exactly (Главная), so it doesn't stay
// highlighted on every nested path. Others match their sub-routes too, e.g.
// /monitoring stays active on /monitoring/:id.
//
// `permission` — право, без которого пункт не показывается; его отсутствие
// означает «видно всем авторизованным». Раньше здесь перечислялись роли, но
// роли теперь заводит администратор, и список в коде разошёлся бы с базой на
// первой же новой роли.
//
// Скрытый пункт — только удобство: доступ решает сервер (@RequirePermission),
// и прямая ссылка на страницу без права всё равно ведёт на главную.
const NAV_ITEMS: readonly {
  to: string
  // Ключ перевода, а не готовая подпись: список объявлен вне компонента, где
  // `t()` ещё нет, да и язык меняется без пересоздания списка.
  labelKey: string
  icon: LucideIcon
  end: boolean
  permission?: Permission
}[] = [
  { to: '/', labelKey: 'nav.home', icon: Home, end: true },
  // Своя карточка — обычный раздел, а не только пункт меню под аватаркой в
  // шапке: туда ходят за телефоном, датой рождения и видимостью своего
  // Instagram, а не раз в полгода.
  { to: '/profile', labelKey: 'nav.profile', icon: UserRound, end: false },
  {
    to: '/accounts',
    labelKey: 'nav.accounts',
    icon: Users,
    end: false,
    permission: 'accounts.view',
  },
  {
    to: '/monitoring',
    labelKey: 'nav.monitoring',
    icon: Activity,
    end: false,
    permission: 'monitoring.view',
  },
  {
    to: '/activity',
    labelKey: 'nav.activity',
    icon: CalendarClock,
    end: false,
  },
  { to: '/tasks', labelKey: 'nav.tasks', icon: ClipboardList, end: false },
  // Без права: чат открыт каждому, у кого есть кабинет, — решает карточка
  // сотрудника, а не роль. Без кабинета страница объясняет, почему пусто.
  { to: '/chats', labelKey: 'nav.chats', icon: MessagesSquare, end: false },
  // Без права: дерево видит каждый, а закрытые вкладки прячет сама страница.
  { to: '/org', labelKey: 'nav.org', icon: Network, end: false },
  {
    to: '/contracts',
    labelKey: 'nav.contracts',
    icon: FileSignature,
    end: false,
    permission: 'contracts.view',
  },
  {
    to: '/video-reports',
    labelKey: 'nav.videoReports',
    icon: Video,
    end: false,
    permission: 'videoReports.view',
  },
  { to: '/calendar', labelKey: 'nav.calendar', icon: CalendarDays, end: false },
  {
    to: '/mailings',
    labelKey: 'nav.mailings',
    icon: Send,
    end: false,
    permission: 'mailings.view',
  },
  {
    to: '/notices',
    labelKey: 'nav.notices',
    icon: BellRing,
    end: false,
    permission: 'notices.view',
  },
  {
    to: '/roles',
    labelKey: 'nav.roles',
    icon: ShieldCheck,
    end: false,
    permission: 'roles.view',
  },
  {
    to: '/configuration',
    labelKey: 'nav.configuration',
    icon: Settings,
    end: false,
    permission: 'configuration.view',
  },
  { to: '/about', labelKey: 'nav.about', icon: Info, end: false },
]

const UNREAD_CAP = 99

// Inner content of the sidebar, shared by the desktop rail and the mobile
// drawer. `onNavigate` lets the drawer close itself when a link is tapped.
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const chatMe = useChatMe()
  const rooms = useRooms(chatMe.data?.cabinet != null)
  const chatUnread = (rooms.data ?? []).reduce((sum, room) => sum + room.unread, 0)

  const navItems = NAV_ITEMS.filter(
    (item) =>
      item.permission === undefined ||
      (user != null &&
        (user.isSuperuser || user.permissions.includes(item.permission))),
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <img
          src="/logo.png"
          alt="SSI"
          className="h-9 w-9 shrink-0 object-contain"
        />
        <span className="text-base font-semibold tracking-tight">SSI</span>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 px-2 py-2">
        {navItems.map(({ to, labelKey, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-accent text-accent-foreground shadow-[inset_3px_0_0_var(--color-gold)]'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            <Icon className="size-4 shrink-0" />
            {t(labelKey)}
            {to === '/chats' && chatUnread > 0 ? (
              <span
                aria-label={t('chat.unreadTotal', { count: chatUnread })}
                className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[12px] font-semibold text-white"
              >
                {chatUnread > UNREAD_CAP ? `${UNREAD_CAP}+` : chatUnread}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
