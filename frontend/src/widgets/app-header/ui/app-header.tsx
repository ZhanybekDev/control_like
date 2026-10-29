import { ChevronDown, LogOut, Menu, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  UserAvatar,
} from '@/shared/ui'
import { AccountAvatar, useMyAccount } from '@/entities/account'
import { useCurrentUser, useLogout } from '@/entities/session'
import { WebPushToggle } from '@/features/enable-web-push'
import { LeaveProposalButton } from '@/features/leave-proposal'
import { LanguageSwitcher } from '@/features/switch-language'
import { ThemeSwitcher } from '@/features/switch-theme'
import { NotificationBell } from '@/widgets/notification-bell'

/**
 * Общая шапка приложения — закреплена сверху на всех страницах.
 *
 * До неё «Оставить предложение» висело плавающей кнопкой в правом нижнем углу и
 * накрывало собой угол таблицы, а имя с выходом жили в футере сайдбара, который
 * на мобиле спрятан в ящик. Обе вещи нужны с любой страницы, поэтому им место в
 * шапке — и выход теперь ровно один, в меню профиля.
 *
 * `sticky`, а не `fixed`: шапка остаётся в потоке, и контент под ней не нужно
 * отодвигать искусственным отступом, который пришлось бы держать в согласии с
 * её высотой.
 */
export function AppHeader({ onMenu }: { onMenu: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const { data: account } = useMyAccount()
  const logout = useLogout()

  // Полное имя, если профиль привязан; иначе логин — у служебной учётки
  // карточки сотрудника нет вовсе.
  const displayName = account?.fullName || user?.username

  function onLogout() {
    logout.mutate(undefined, {
      onSuccess: () => navigate('/login', { replace: true }),
    })
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/70 bg-background px-4">
      {/* Кнопка меню только там, где сайдбар спрятан в ящик. */}
      <Button
        variant="ghost"
        size="icon"
        onClick={onMenu}
        aria-label={t('nav.open')}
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
        <ThemeSwitcher />
        <LanguageSwitcher />
        <LeaveProposalButton />
        <NotificationBell footer={<WebPushToggle />} />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              // Имя кнопки не должно зависеть от ширины экрана: подпись рядом с
              // аватаром на узком экране скрыта, и без aria-label от кнопки
              // остались бы одни инициалы.
              aria-label={
                displayName ? `Меню профиля: ${displayName}` : 'Меню профиля'
              }
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-muted data-[state=open]:text-foreground"
            >
              {account ? (
                <AccountAvatar account={account} className="size-7 text-xs" />
              ) : (
                <UserAvatar
                  name={displayName ?? '—'}
                  className="size-7 text-xs"
                />
              )}
              {/* Имя прячется на узком экране: аватар остаётся понятной целью, а
                  длинное ФИО вытеснило бы соседние кнопки за край. */}
              <span className="hidden max-w-40 truncate sm:inline">
                {displayName}
              </span>
              <ChevronDown className="size-4 shrink-0 opacity-60" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={() => navigate('/profile')}>
              <UserRound />
              {t('nav.profile')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={logout.isPending}
              onSelect={onLogout}
            >
              <LogOut />
              {t('nav.logout')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
