import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LogIn, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label, PasswordInput } from '@/shared/ui'
import { normalizePin, PIN_DIGITS } from '@/shared/lib/pin'
import { useLogin } from '@/entities/session'

export function LoginForm() {
  const { t } = useTranslation()
  const login = useLogin()
  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')

  // Форма считает только цифры и НЕ разбирает структуру ПИНа, хотя раньше
  // разбирала. Причина: у сотрудников, заведённых до появления ПИНа, он
  // временный — четырнадцать цифр, начинающихся с нуля, — и строгий разбор
  // (первая цифра 1 или 2, цифры 2–9 — дата рождения) отверг бы их прямо здесь,
  // не дав войти вовсе. Настоящий ПИН по-прежнему проверяется строго там, где
  // его вводят: в мастере первого входа и в карточке сотрудника.
  const digits = normalizePin(pin)
  const canSubmit =
    digits.length === PIN_DIGITS && password.length > 0 && !login.isPending

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    login.mutate({ username: digits, password })
  }

  // 401 means bad credentials (friendly message); anything else is a real
  // failure (network/server) and must be shown verbatim, not masked.
  const errorMessage = login.isError
    ? login.error instanceof ApiError && login.error.status === 401
      ? t('login.wrongCredentials')
      : login.error.message
    : null

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="username">{t('login.pin')}</Label>
        <Input
          id="username"
          autoComplete="off"
          inputMode="numeric"
          autoFocus
          placeholder={t('login.pinPlaceholder', { count: PIN_DIGITS })}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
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
