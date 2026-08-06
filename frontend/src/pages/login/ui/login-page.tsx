import { Link, Navigate, useLocation } from 'react-router-dom'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/ui'
import { LoginForm } from '@/features/login'
import { useCurrentUser } from '@/entities/session'

interface LocationState {
  from?: { pathname?: string }
}

export function LoginPage() {
  const location = useLocation()
  const { data: user, isPending } = useCurrentUser()

  // Avoid flashing the form before we know whether a session already exists.
  if (isPending) return null

  if (user) {
    const from = (location.state as LocationState | null)?.from?.pathname ?? '/'
    return <Navigate to={from} replace />
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-3 text-center">
          <img
            src="/logo.png"
            alt="SSI"
            className="mx-auto size-16 object-contain"
          />
          <CardTitle className="text-xl">Вход</CardTitle>
          <CardDescription>Войди, чтобы продолжить.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <LoginForm />
          <p className="text-center text-sm text-muted-foreground">
            Нет аккаунта?{' '}
            <Link
              to="/register"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Отправить заявку
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
