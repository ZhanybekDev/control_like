import {
  Activity,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FileSignature,
  FileUser,
  Home,
  Info,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/shared/lib'
import { useCurrentUser, type UserRole } from '@/entities/session'

// `end` marks routes that must match exactly (Главная), so it doesn't stay
// highlighted on every nested path. Others match their sub-routes too, e.g.
// /monitoring stays active on /monitoring/:id.
//
// `roles` перечисляет, кому пункт виден; его отсутствие — «видно всем
// авторизованным». Раньше здесь стоял булев `adminOnly`, но пункт «виден
// администратору И кадровику» в него не ложится, а второй флаг рядом с первым
// превратил бы видимость в комбинаторику флагов вместо ролей. Скрытый пункт —
// только удобство: доступ решает сервер (@Roles).
const ADMIN_ONLY: readonly UserRole[] = ['admin']
const CONTRACTS_ROLES: readonly UserRole[] = ['admin', 'hr']

const NAV_ITEMS: readonly {
  to: string
  label: string
  icon: LucideIcon
  end: boolean
  roles?: readonly UserRole[]
}[] = [
  { to: '/', label: 'Главная', icon: Home, end: true },
  {
    to: '/accounts',
    label: 'Пользователи',
    icon: Users,
    end: false,
    roles: ADMIN_ONLY,
  },
  {
    to: '/monitoring',
    label: 'Мониторинг',
    icon: Activity,
    end: false,
    roles: ADMIN_ONLY,
  },
  {
    to: '/activity',
    label: 'Активность',
    icon: CalendarClock,
    end: false,
    roles: ADMIN_ONLY,
  },
  { to: '/tasks', label: 'Задания', icon: ClipboardList, end: false },
  {
    to: '/contracts',
    label: 'Контракты',
    icon: FileSignature,
    end: false,
    roles: CONTRACTS_ROLES,
  },
  {
    to: '/cv',
    label: 'Анкеты',
    icon: FileUser,
    end: false,
    roles: ADMIN_ONLY,
  },
  { to: '/calendar', label: 'Календарь', icon: CalendarDays, end: false },
  {
    to: '/configuration',
    label: 'Конфигурация',
    icon: Settings,
    end: false,
    roles: ADMIN_ONLY,
  },
  { to: '/about', label: 'О программе', icon: Info, end: false },
]

// Inner content of the sidebar, shared by the desktop rail and the mobile
// drawer. `onNavigate` lets the drawer close itself when a link is tapped.
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: user } = useCurrentUser()

  const navItems = NAV_ITEMS.filter(
    (item) =>
      item.roles === undefined ||
      (user !== undefined && user !== null && item.roles.includes(user.role)),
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
