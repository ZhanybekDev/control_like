import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/ui'
import { SubmitAccountForm } from '@/features/submit-account'

export function RegisterPage() {
  const [submitted, setSubmitted] = useState(false)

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
            </div>
          ) : (
            <SubmitAccountForm onSuccess={() => setSubmitted(true)} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
