import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LogIn, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Label, PasswordInput, PhoneInput } from '@/shared/ui'
import { isValidKgPhone, normalizeKgPhone } from '@/shared/lib'
import { isLoginRateLimitedError, isTooManyRequestsError, useLogin } from '@/entities/session'

export function LoginForm() {
  const { t } = useTranslation()
  const login = useLogin()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')

  const canSubmit = isValidKgPhone(phone) && password.length > 0 && !login.isPending

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    login.mutate({ phone: normalizeKgPhone(phone), password })
  }

  // 401 — неверный номер или пароль; 429 с кодом лимита входа — исчерпаны
  // попытки по номеру (ждать 15 минут); 429 без него — общий троттлер запросов
  // (ждать минуту). Тексты берутся из каталогов, потому что сервер отвечает
  // только по-русски. Всё остальное — настоящий сбой (сеть, сервер), он
  // показывается как есть.
  function errorMessageOf(error: Error): string {
    if (error instanceof ApiError && error.status === 401) return t('login.wrongCredentials')
    if (isLoginRateLimitedError(error)) return t('login.tooManyAttempts')
    if (isTooManyRequestsError(error)) return t('login.tooManyRequests')
    return error.message
  }

  const errorMessage = login.isError ? errorMessageOf(login.error) : null

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="phone">{t('login.phone')}</Label>
        <PhoneInput
          id="phone"
          autoComplete="username"
          autoFocus
          value={phone}
          onChange={setPhone}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">{t('login.password')}</Label>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {errorMessage}
        </div>
      ) : null}

      <Button type="submit" size="lg" className="w-full" disabled={!canSubmit}>
        <LogIn />
        {login.isPending ? t('login.submitting') : t('login.submit')}
      </Button>
    </form>
  )
}
