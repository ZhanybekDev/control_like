import { NotificationMessagePage } from '@/pages/notification-message'
import { PostReminderPage } from '@/pages/post-reminder'
import { WebPushSync, WebPushPrompt } from '@/features/enable-web-push'
import { useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppSidebar } from '@/widgets/app-sidebar'
import { AppHeader } from '@/widgets/app-header'
import { LanguageSwitcher, useLanguageFromProfile } from '@/features/switch-language'
import { InstagramConnectionDialog } from '@/features/instagram-connection'
import { AccountSetupDialog } from '@/features/account-setup'
import { MandatoryNoticeGate } from '@/features/mandatory-notice-gate'
import { AccountsPage } from '@/pages/accounts'
import { ActivityPage } from '@/pages/activity'
import { MonitoringPage } from '@/pages/monitoring'
import { MonitoringPostPage } from '@/pages/monitoring-post'
import { CalendarPage } from '@/pages/calendar'
import { TasksPage } from '@/pages/tasks'
import { TaskPage } from '@/pages/task'
import { AboutPage } from '@/pages/about'
import { AboutMePage } from '@/pages/about-me'
import { HomePage } from '@/pages/home'
import { ConfigurationPage } from '@/pages/configuration'
import { ContractsPage } from '@/pages/contracts'
import { LoginPage } from '@/pages/login'
import { RegisterPage } from '@/pages/register'
import { NotFoundPage } from '@/pages/not-found'
import { useCurrentUser, useHasPermission } from '@/entities/session'
import type { Permission } from '@/shared/model'
import { MailingsPage } from '@/pages/mailings'
import { NoticesPage } from '@/pages/notices'
import { OrgPage } from '@/pages/org'
import { RolesPage } from '@/pages/roles'
import { ChatsPage } from '@/pages/chats'
import { VideoReportsPage } from '@/pages/video-reports'
import { RealtimeBridge } from './realtime-bridge'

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

// Гейт по праву, а не по роли: какие роли существуют, знает только база, и
// перечислять их здесь значило бы возвращать хардкод, ради снятия которого
// всё и затевалось.
//
// Это удобство, а не защита: человека без права просто уводит на главную,
// чтобы он не смотрел на страницу, где ему нечего делать. Доступ к данным
// решает сервер — маршрут закрыт @RequirePermission независимо от того, что
// показал фронт.
function RequirePermission({
  permission,
  children,
}: {
  permission: Permission
  children: ReactNode
}) {
  const { data: user, isPending } = useCurrentUser()
  const allowed = useHasPermission(permission)

  if (isPending) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace />
  if (!allowed) return <Navigate to="/" replace />
  return <>{children}</>
}

function AppLayout() {
  // The drawer closes itself on link taps (onNavigate), backdrop click, the
  // close button, and Escape — so no route-change effect is needed here.
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  // На новом устройстве язык берётся из карточки сотрудника — там же, откуда
  // его читает бот. Сделанный в этом браузере выбор главнее.
  useLanguageFromProfile()

  // `dvh`, а не `screen` (100vh): на iOS 100vh — высота со свёрнутыми панелями
  // Safari, она больше видимой. Страница во весь экран (чаты — `100dvh` минус
  // шапка) оставляла бы под собой полосу, и документ прокручивался вместе с
  // шапкой треда и полем ввода.
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <AppSidebar open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <div className="lg:pl-64">
        <AppHeader onMenu={() => setMobileNavOpen(true)} />
        {/* Full-width content with minimal side gutters — pages fill the space
            next to the sidebar instead of being capped and centered. */}
        <main className="px-4 py-6 sm:px-6">
          <WebPushPrompt />
          <Outlet />
        </main>
      </div>
      {/* Mounted app-wide so the cookie-update modal can be opened from the
          header indicator or auto-triggered by an expired-session response
          (subscription checks) on any page. */}
      <InstagramConnectionDialog />
      {/* Forces a first-login password change for anyone still on the default. */}
      <AccountSetupDialog />
      {/* Обязательные уведомления: окно с кнопкой «Сделал» на любой странице. */}
      <MandatoryNoticeGate languageSwitcher={<LanguageSwitcher />} />
      <RealtimeBridge />
      <WebPushSync />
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
        {/* /app здесь нет намеренно: у Telegram Mini App своя точка входа
            (app.html → app/miniapp), чтобы телефон не грузил ради неё админку. */}
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<HomePage />} />
          {/* Своя карточка сотрудника — открывается из меню профиля в шапке. */}
          <Route path="/messages/:id" element={<NotificationMessagePage />} />
          <Route path="/posts/:id" element={<PostReminderPage />} />
          <Route path="/profile" element={<AboutMePage />} />
          {/* Admin-only sections. */}
          <Route
            path="/accounts"
            element={
              <RequirePermission permission="accounts.view">
                <AccountsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/monitoring"
            element={
              <RequirePermission permission="monitoring.view">
                <MonitoringPage />
              </RequirePermission>
            }
          />
          <Route path="/activity" element={<ActivityPage />} />
          <Route
            path="/monitoring/:id"
            element={
              <RequirePermission permission="monitoring.view">
                <MonitoringPostPage />
              </RequirePermission>
            }
          />
          <Route path="/tasks" element={<TasksPage />} />
          {/* Оргструктура открыта любому авторизованному: вкладки кадров и
              мониторинга внутри страницы прячутся по правам, а само дерево —
              справочник, по которому в организации ориентируются. */}
          <Route path="/org" element={<OrgPage />} />
          <Route path="/tasks/:id" element={<TaskPage />} />
          <Route path="/chats" element={<ChatsPage />} />
          <Route path="/chats/:cabinet" element={<ChatsPage />} />
          <Route path="/chats/observed/:observedRoomId" element={<ChatsPage />} />
          {/* Дни рождения видит любой авторизованный — не admin-only. */}
          <Route path="/calendar" element={<CalendarPage />} />
          <Route
            path="/configuration"
            element={
              <RequirePermission permission="configuration.view">
                <ConfigurationPage />
              </RequirePermission>
            }
          />
          <Route
            path="/contracts"
            element={
              <RequirePermission permission="contracts.view">
                <ContractsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/mailings"
            element={
              <RequirePermission permission="mailings.view">
                <MailingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/notices"
            element={
              <RequirePermission permission="notices.view">
                <NoticesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/roles"
            element={
              <RequirePermission permission="roles.view">
                <RolesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/video-reports"
            element={
              <RequirePermission permission="videoReports.view">
                <VideoReportsPage />
              </RequirePermission>
            }
          />
          <Route path="/about" element={<AboutPage />} />
        </Route>
        {/* Любой другой адрес — «Такой страницы нет» вне оболочки и без входа:
            по старой публичной ссылке может прийти человек без учётки. */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
