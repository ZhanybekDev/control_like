import {
  useSetAccountRole,
  type Account,
  type AccountRole,
} from '@/entities/account'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

// Role editor for a row in the «Пользователи» table. Every person is a regular
// «Пользователь» by default; promoting to «Администратор» provisions their login
// on the backend. Editing your own role is blocked (the backend rejects it too).
export function AccountRoleSelect({
  account,
  currentUsername,
}: {
  account: Account
  currentUsername: string | undefined
}) {
  const setRole = useSetAccountRole()
  const loginUsername = account.telegramUsername ?? account.username
  const isSelf = currentUsername != null && loginUsername === currentUsername
  const role: AccountRole = account.role ?? 'user'

  return (
    <div className="flex flex-col gap-1">
      <select
        className={selectClass}
        aria-label={`Роль: ${account.fullName || account.username}`}
        value={role}
        disabled={isSelf || setRole.isPending}
        title={isSelf ? 'Нельзя изменить свою роль' : 'Роль'}
        onChange={(event) =>
          setRole.mutate({
            id: account.id,
            role: event.target.value as AccountRole,
          })
        }
      >
        <option value="user">Пользователь</option>
        <option value="hr">Кадровик</option>
        <option value="admin">Администратор</option>
      </select>
      {setRole.isError ? (
        <span className="text-xs text-destructive">
          {setRole.error.message}
        </span>
      ) : null}
    </div>
  )
}
