import { useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { AppSidebar, SidebarMobileHeader } from '@/widgets/app-sidebar'
import { InstagramConnectionDialog } from '@/features/instagram-connection'
import { AccountSetupDialog } from '@/features/account-setup'
import { LeaveProposalButton } from '@/features/leave-proposal'
import { AccountsPage } from '@/pages/accounts'
import { ActivityPage } from '@/pages/activity'
import { MonitoringPage } from '@/pages/monitoring'
import { MonitoringPostPage } from '@/pages/monitoring-post'
import { CalendarPage } from '@/pages/calendar'
import { TasksPage } from '@/pages/tasks'
import { TaskPage } from '@/pages/task'
import { AboutPage } from '@/pages/about'
import { AboutMePage } from '@/pages/about-me'
import { ConfigurationPage } from '@/pages/configuration'
import { ContractsPage } from '@/pages/contracts'
import { CvPage } from '@/pages/cv'
import { CvPrintPage } from '@/pages/cv-print'
import { LoginPage } from '@/pages/login'
import { RegisterPage } from '@/pages/register'
import { ApplyPage } from '@/pages/apply'
import { CheckinPage } from '@/pages/checkin'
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

// Admin-only pages (users, monitoring, configuration): a regular user who
// reaches one directly by URL is sent back to their home page.
function RequireAdmin({ children }: { children: ReactNode }) {
  const { data: user, isPending } = useCurrentUser()

  if (isPending) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

// Реестр контрактов: кадровик и администратор. Отдельный гейт, а не `RequireAdmin`:
// у кадровика нет прав администратора и не должно появиться. Решение всё равно
// принимает сервер (@Roles('admin','hr')) — здесь только не показываем страницу,
// на которой человеку нечего делать.
function RequireContractsAccess({ children }: { children: ReactNode }) {
  const { data: user, isPending } = useCurrentUser()

  if (isPending) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== 'admin' && user.role !== 'hr') {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}

function AppLayout() {
  // The drawer closes itself on link taps (onNavigate), backdrop click, the
  // close button, and Escape — so no route-change effect is needed here.
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <AppSidebar open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <div className="lg:pl-64">
        <SidebarMobileHeader onMenu={() => setMobileNavOpen(true)} />
        {/* Full-width content with minimal side gutters — pages fill the space
            next to the sidebar instead of being capped and centered. */}
        <main className="px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
      {/* Mounted app-wide so the cookie-update modal can be opened from the
          home card or auto-triggered by a failed like check on any page. */}
      <InstagramConnectionDialog />
      {/* Forces a first-login password change for anyone still on the default. */}
      <AccountSetupDialog />
      {/* App-wide «Оставить предложение» button, available on every page. */}
      <LeaveProposalButton />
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
        {/* Public candidate questionnaire — open to anyone with the link. */}
        <Route path="/apply" element={<ApplyPage />} />
        {/* Telegram Mini App: отметка рабочего дня. Вне RequireAuth намеренно —
            сотрудник открывает её из бота и в веб-интерфейс не залогинен, личность
            подтверждает подпись initData на сервере. */}
        <Route path="/checkin" element={<CheckinPage />} />
        {/* Printable CV, outside the app shell so the sidebar never prints. */}
        <Route
          path="/cv/:id/print"
          element={
            <RequireAdmin>
              <CvPrintPage />
            </RequireAdmin>
          }
        />
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          {/* The home page is the user's own profile ("Обо мне"). */}
          <Route path="/" element={<AboutMePage />} />
          {/* Admin-only sections. */}
          <Route
            path="/accounts"
            element={
              <RequireAdmin>
                <AccountsPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/monitoring"
            element={
              <RequireAdmin>
                <MonitoringPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/activity"
            element={
              <RequireAdmin>
                <ActivityPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/monitoring/:id"
            element={
              <RequireAdmin>
                <MonitoringPostPage />
              </RequireAdmin>
            }
          />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/tasks/:id" element={<TaskPage />} />
          {/* Дни рождения видит любой авторизованный — не admin-only. */}
          <Route path="/calendar" element={<CalendarPage />} />
          <Route
            path="/configuration"
            element={
              <RequireAdmin>
                <ConfigurationPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/cv"
            element={
              <RequireAdmin>
                <CvPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/contracts"
            element={
              <RequireContractsAccess>
                <ContractsPage />
              </RequireContractsAccess>
            }
          />
          <Route path="/about" element={<AboutPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
