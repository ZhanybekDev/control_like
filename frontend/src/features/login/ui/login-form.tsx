import { useState, type FormEvent } from 'react'
import { LogIn, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label } from '@/shared/ui'
import { useLogin } from '@/entities/session'

export function LoginForm() {
  const login = useLogin()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!username.trim() || !password) return
    login.mutate({ username: username.trim(), password })
  }

  // 401 means bad credentials (friendly message); anything else is a real
  // failure (network/server) and must be shown verbatim, not masked.
  const errorMessage = login.isError
    ? login.error instanceof ApiError && login.error.status === 401
      ? 'Неверный логин или пароль.'
      : login.error.message
    : null

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="username">Логин</Label>
        <Input
          id="username"
          autoComplete="username"
          autoFocus
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="admin"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">Пароль</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Введи пароль"
        />
      </div>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {errorMessage}
        </div>
      ) : null}

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={login.isPending || !username.trim() || !password}
      >
        <LogIn />
        {login.isPending ? 'Вхожу…' : 'Войти'}
      </Button>
    </form>
  )
}
