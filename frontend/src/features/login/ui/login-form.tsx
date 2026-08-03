import { useState, type FormEvent } from 'react'
import { LogIn, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label, PasswordInput } from '@/shared/ui'
import { formatKgPhoneInput, isValidKgPhone } from '@/shared/lib/phone'
import { useLogin } from '@/entities/session'

export function LoginForm() {
  const login = useLogin()
  // Два отдельных состояния, а не одно поле: переключение галочки не должно
  // тащить набранный ПИН в поле номера и наоборот.
  const [pin, setPin] = useState('')
  const [phone, setPhone] = useState('')
  const [byPhone, setByPhone] = useState(false)
  const [password, setPassword] = useState('')

  const identifier = byPhone ? phone : pin
  // Номер проверяем формой: «+996 509» пропускать в запрос незачем, ответ всё
  // равно будет 401, но пользователю он ничего не объяснит.
  const identifierValid = byPhone
    ? isValidKgPhone(phone)
    : pin.trim().length > 0
  const canSubmit = identifierValid && password.length > 0 && !login.isPending

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    login.mutate({ username: identifier.trim(), password })
  }

  // 401 means bad credentials (friendly message); anything else is a real
  // failure (network/server) and must be shown verbatim, not masked.
  const errorMessage = login.isError
    ? login.error instanceof ApiError && login.error.status === 401
      ? byPhone
        ? 'Неверный номер или пароль.'
        : 'Неверный ПИН или пароль.'
      : login.error.message
    : null

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="username">{byPhone ? 'Номер WhatsApp' : 'ПИН'}</Label>
        {byPhone ? (
          <Input
            id="username"
            autoComplete="tel"
            inputMode="tel"
            autoFocus
            placeholder="+996 XXX XXX XXX"
            value={phone}
            onChange={(e) => setPhone(formatKgPhoneInput(e.target.value))}
          />
        ) : (
          <Input
            id="username"
            autoComplete="off"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
        )}
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={byPhone}
          onChange={(e) => setByPhone(e.target.checked)}
        />
        У меня нет ПИН — войти по номеру WhatsApp
      </label>

      <div className="space-y-1.5">
        <Label htmlFor="password">Пароль</Label>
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
        {login.isPending ? 'Вхожу…' : 'Войти'}
      </Button>
    </form>
  )
}
