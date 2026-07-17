import { Menu } from 'lucide-react'
import { Button } from '@/shared/ui'

// Slim top bar shown only below lg, carrying the hamburger that opens the
// sidebar drawer. On lg+ the sidebar is always visible, so this is hidden.
export function SidebarMobileHeader({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/70 bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 lg:hidden">
      <Button
        variant="ghost"
        size="icon"
        onClick={onMenu}
        aria-label="Открыть меню"
      >
        <Menu className="size-5" />
      </Button>
      <img src="/logo.png" alt="" className="size-7 shrink-0 object-contain" />
      <span className="text-sm font-semibold tracking-tight">SSI</span>
    </header>
  )
}
