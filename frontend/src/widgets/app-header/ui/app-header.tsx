import { Menu } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { Button, UserAvatar } from '@/shared/ui'
import { cn } from '@/shared/lib'
import { AccountAvatar, useMyAccount } from '@/entities/account'
import { useCurrentUser } from '@/entities/session'
import { LeaveProposalButton } from '@/features/leave-proposal'

/**
 * Общая шапка приложения — закреплена сверху на всех страницах.
 *
 * До неё «Оставить предложение» висело плавающей кнопкой в правом нижнем углу и
 * накрывало собой угол таблицы, а к своему профилю можно было попасть только
 * через пункт меню. Обе вещи нужны с любой страницы, поэтому им место в шапке.
 *
 * `sticky`, а не `fixed`: шапка остаётся в потоке, и контент под ней не нужно
 * отодвигать искусственным отступом, который пришлось бы держать в согласии с
 * её высотой.
 */
export function AppHeader({ onMenu }: { onMenu: () => void }) {
  const { data: user } = useCurrentUser()
  const { data: account } = useMyAccount()

  // Полное имя, если профиль привязан; иначе логин — у служебной учётки
  // карточки сотрудника нет вовсе.
  const displayName = account?.fullName || user?.username

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/70 bg-background px-4">
      {/* Кнопка меню только там, где сайдбар спрятан в ящик. */}
      <Button
        variant="ghost"
        size="icon"
        onClick={onMenu}
        aria-label="Открыть меню"
        className="lg:hidden"
      >
        <Menu className="size-5" />
      </Button>
      <img
        src="/logo.png"
        alt=""
        className="size-7 shrink-0 object-contain lg:hidden"
      />
      <span className="text-sm font-semibold tracking-tight lg:hidden">SSI</span>

      <div className="ml-auto flex items-center gap-2">
        <LeaveProposalButton />

        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors',
              isActive
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )
          }
        >
          {account ? (
            <AccountAvatar account={account} className="size-7 text-xs" />
          ) : (
            <UserAvatar name={displayName ?? '—'} className="size-7 text-xs" />
          )}
          {/* Имя прячется на узком экране: аватар остаётся понятной целью, а
              длинное ФИО вытеснило бы соседние кнопки за край. */}
          <span className="hidden max-w-40 truncate sm:inline">
            {displayName}
          </span>
        </NavLink>
      </div>
    </header>
  )
}
