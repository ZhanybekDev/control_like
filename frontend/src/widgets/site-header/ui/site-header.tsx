import { Heart, LogOut, Moon, Sun, UserRound } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui'
import { useThemeStore } from '@/features/theme-toggle'
import { useCurrentUser, useLogout } from '@/entities/session'

export function SiteHeader() {
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const theme = useThemeStore((state) => state.theme)
  const toggleTheme = useThemeStore((state) => state.toggle)
  const logout = useLogout()

  function onLogout() {
    logout.mutate(undefined, {
      onSuccess: () => navigate('/login', { replace: true }),
    })
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <NavLink to="/" aria-label="Control Like" className="flex items-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
            <Heart className="h-5 w-5" strokeWidth={2.25} />
          </span>
        </NavLink>

        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={user.username}>
                <UserRound className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel className="flex items-center gap-1.5 font-medium">
                <UserRound className="size-4 text-muted-foreground" />
                {user.username}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => toggleTheme()}>
                {theme === 'light' ? <Moon /> : <Sun />}
                {theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={onLogout}
                disabled={logout.isPending}
              >
                <LogOut />
                Выйти
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </header>
  )
}
