import { Heart } from 'lucide-react'
import { Navigate, useLocation } from 'react-router-dom'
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
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Heart className="h-6 w-6" strokeWidth={2.25} />
          </div>
          <CardTitle className="text-xl">Вход</CardTitle>
          <CardDescription>Войди, чтобы продолжить.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </div>
  )
}
