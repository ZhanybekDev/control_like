import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { SiteHeader } from '@/widgets/site-header'
import { InstagramConnectionDialog } from '@/features/instagram-connection'
import { HomePage } from '@/pages/home'
import { AccountsPage } from '@/pages/accounts'
import { MonitoringPage } from '@/pages/monitoring'
import { MonitoringPostPage } from '@/pages/monitoring-post'
import { AboutPage } from '@/pages/about'
import { LoginPage } from '@/pages/login'
import { RegisterPage } from '@/pages/register'
import { SubmissionsPage } from '@/pages/submissions'
import { useCurrentUser } from '@/entities/session'

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}

// Gate for the authenticated area: unknown session → loader, no session →
// redirect to /login (remembering where the user wanted to go).
function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation()
  const { data: user, isPending } = useCurrentUser()

  if (isPending) return <FullScreenLoader />
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  return <>{children}</>
}

function AppLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      {/* Mounted app-wide so the cookie-update modal can be opened from the
          home card or auto-triggered by a failed like check on any page. */}
      <InstagramConnectionDialog />
    </div>
  )
}

export function RouterProvider() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* Public self-registration — no auth, outside the app shell. */}
        <Route path="/register" element={<RegisterPage />} />
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<HomePage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/submissions" element={<SubmissionsPage />} />
          <Route path="/monitoring" element={<MonitoringPage />} />
          <Route path="/monitoring/:id" element={<MonitoringPostPage />} />
          <Route path="/about" element={<AboutPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
