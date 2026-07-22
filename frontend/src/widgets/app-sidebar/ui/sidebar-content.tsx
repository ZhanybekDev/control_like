import {
  Activity,
  ClipboardList,
  Flame,
  Home,
  Info,
  LogOut,
  Users,
} from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { cn } from '@/shared/lib'
import { Button, UserAvatar } from '@/shared/ui'
import { useCurrentUser, useLogout } from '@/entities/session'

// `end` marks routes that must match exactly (Главная), so it doesn't stay
// highlighted on every nested path. Others match their sub-routes too, e.g.
// /monitoring stays active on /monitoring/:id.
const NAV_ITEMS = [
  { to: '/', label: 'Главная', icon: Home, end: true },
  { to: '/accounts', label: 'Пользователи', icon: Users, end: false },
  { to: '/monitoring', label: 'Мониторинг', icon: Activity, end: false },
  { to: '/scraper', label: 'Виральные видео', icon: Flame, end: false },
  { to: '/tasks', label: 'Задания', icon: ClipboardList, end: false },
  { to: '/about', label: 'О программе', icon: Info, end: false },
] as const

// Inner content of the sidebar, shared by the desktop rail and the mobile
// drawer. `onNavigate` lets the drawer close itself when a link is tapped.
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const logout = useLogout()

  function onLogout() {
    logout.mutate(undefined, {
      onSuccess: () => navigate('/login', { replace: true }),
    })
  }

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
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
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

      <div className="mt-auto border-t border-border/70 p-2">
        {user ? (
          <div className="flex items-center gap-2 px-3 py-1.5 text-sm">
            <UserAvatar name={user.username} className="size-6 text-[10px]" />
            <span className="truncate font-medium">{user.username}</span>
          </div>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-destructive hover:text-destructive"
          onClick={onLogout}
          disabled={logout.isPending}
        >
          <LogOut />
          Выйти
        </Button>
      </div>
    </div>
  )
}
