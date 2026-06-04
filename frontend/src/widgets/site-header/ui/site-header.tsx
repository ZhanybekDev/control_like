import { Heart } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import { ThemeToggle } from '@/features/theme-toggle'
import { LanguageSwitcher } from '@/features/language-switcher'

export function SiteHeader() {
  const { t } = useTranslation()
  const nav = [
    { to: '/', label: t('header.nav_home'), end: true },
    { to: '/accounts', label: t('header.nav_accounts'), end: false },
    { to: '/check', label: t('header.nav_check'), end: false },
    { to: '/about', label: t('header.nav_about'), end: false },
  ]

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <NavLink to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
            <Heart className="h-5 w-5" strokeWidth={2.25} />
          </span>
          <span className="text-lg font-semibold tracking-tight">
            {t('header.brand')}
            <span className="text-primary">.</span>
          </span>
        </NavLink>

        <nav className="flex items-center gap-1">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
          <LanguageSwitcher />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  )
}
