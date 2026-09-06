import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/ui'
import { useCurrentUser } from '@/entities/session'
import { SubmitAccountForm } from '@/features/submit-account'

// After the request is sent, the applicant is taken to the login page (they log
// in once an admin approves the account). Auto-redirects, with a button to go now.
const REDIRECT_DELAY_MS = 5000

export function RegisterPage() {
  const { t } = useTranslation()
  const [submitted, setSubmitted] = useState(false)
  const navigate = useNavigate()
  const { data: user, isPending } = useCurrentUser()

  useEffect(() => {
    if (!submitted) return
    const timer = setTimeout(() => navigate('/login'), REDIRECT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [submitted, navigate])

  // A logged-in user has no reason to register — send them to their home page.
  if (isPending) return null
  if (user) return <Navigate to="/" replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3 text-center">
          <img
            src="/logo.png"
            alt="SSI"
            className="mx-auto size-16 object-contain"
          />
          <CardTitle className="text-xl">
            {submitted ? 'Заявка отправлена' : 'Заявка на добавление'}
          </CardTitle>
          <CardDescription>
            {submitted ? 'Спасибо! Мы проверим заявку и добавим аккаунт.' : 'Заполни данные — после проверки аккаунт добавят в список.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submitted ? (
            <div className="flex flex-col items-center gap-4 py-2">
              <CheckCircle2 className="size-12 text-foreground" />
              <Button className="w-full" onClick={() => navigate('/login')}>
                {t('login.submit')}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <SubmitAccountForm onSuccess={() => setSubmitted(true)} />
              <p className="text-center text-sm text-muted-foreground">
                Уже есть аккаунт?{' '}
                <Link
                  to="/login"
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {t('login.submit')}
                </Link>
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
