import {
  Activity,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FileSignature,
  FileUser,
  Home,
  Info,
  Send,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/shared/lib'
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
  label: string
  icon: LucideIcon
  end: boolean
  permission?: Permission
}[] = [
  { to: '/', label: 'Главная', icon: Home, end: true },
  // Своя карточка — обычный раздел, а не только пункт меню под аватаркой в
  // шапке: туда ходят за телефоном, ПИНом и видимостью своего Instagram, а не
  // раз в полгода.
  { to: '/profile', label: 'Мой профиль', icon: UserRound, end: false },
  {
    to: '/accounts',
    label: 'Пользователи',
    icon: Users,
    end: false,
    permission: 'accounts.view',
  },
  {
    to: '/monitoring',
    label: 'Мониторинг',
    icon: Activity,
    end: false,
    permission: 'monitoring.view',
  },
  {
    to: '/activity',
    label: 'КПД',
    icon: CalendarClock,
    end: false,
  },
  { to: '/tasks', label: 'Задания', icon: ClipboardList, end: false },
  {
    to: '/contracts',
    label: 'Контракты',
    icon: FileSignature,
    end: false,
    permission: 'contracts.view',
  },
  {
    to: '/cv',
    label: 'Анкеты',
    icon: FileUser,
    end: false,
    permission: 'cv.view',
  },
  { to: '/calendar', label: 'Календарь', icon: CalendarDays, end: false },
  {
    to: '/mailings',
    label: 'Рассылки',
    icon: Send,
    end: false,
    permission: 'mailings.view',
  },
  {
    to: '/roles',
    label: 'Роли и доступы',
    icon: ShieldCheck,
    end: false,
    permission: 'roles.view',
  },
  {
    to: '/configuration',
    label: 'Конфигурация',
    icon: Settings,
    end: false,
    permission: 'configuration.view',
  },
  { to: '/about', label: 'О программе', icon: Info, end: false },
]

// Inner content of the sidebar, shared by the desktop rail and the mobile
// drawer. `onNavigate` lets the drawer close itself when a link is tapped.
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: user } = useCurrentUser()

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
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            <Icon className="size-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
