import { useState, type FormEvent } from 'react'
import { Plus, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label } from '@/shared/ui'
import { useCreateUser, type UserRole } from '@/entities/user'

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'

export function AddUserForm({ onSuccess }: { onSuccess?: () => void } = {}) {
  const create = useCreateUser()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('user')

  const usernameValid = username.trim().length >= 3
  const passwordValid = password.length >= 6
  const canSubmit = usernameValid && passwordValid

  const errorMessage = create.isError
    ? create.error instanceof ApiError && create.error.status === 409
      ? 'Пользователь с таким логином уже существует.'
      : create.error.message
    : null

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    await create.mutateAsync(
      { username: username.trim().toLowerCase(), password, role },
      {
        onSuccess: () => {
          setUsername('')
          setPassword('')
          setRole('user')
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="new-username">Логин</Label>
        <Input
          id="new-username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="off"
          aria-invalid={username.length > 0 && !usernameValid}
        />
        {username.length > 0 && !usernameValid ? (
          <p className="text-sm text-destructive">Логин — минимум 3 символа.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="new-password">Пароль</Label>
        <Input
          id="new-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          aria-invalid={password.length > 0 && !passwordValid}
        />
        {password.length > 0 && !passwordValid ? (
          <p className="text-sm text-destructive">Пароль — минимум 6 символов.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="new-role">Роль</Label>
        <select
          id="new-role"
          className={selectClass}
          value={role}
          onChange={(event) => setRole(event.target.value as UserRole)}
        >
          <option value="user">Пользователь</option>
          <option value="admin">Администратор</option>
        </select>
      </div>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {errorMessage}
        </div>
      ) : null}

      <Button type="submit" disabled={create.isPending || !canSubmit}>
        <Plus />
        {create.isPending ? 'Добавляю…' : 'Добавить пользователя'}
      </Button>
    </form>
  )
}
