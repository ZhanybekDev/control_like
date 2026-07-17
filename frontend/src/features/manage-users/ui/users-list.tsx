import { Trash2 } from 'lucide-react'
import { Button, Skeleton, UserAvatar } from '@/shared/ui'
import {
  useDeleteUser,
  useUpdateUserRole,
  useUsers,
  type UserRole,
} from '@/entities/user'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

// Lists every login with an editable role and a delete action. The current
// user's own row can't change its role or be deleted (the backend blocks both),
// so no admin can lock themselves out.
export function UsersList({ currentUserId }: { currentUserId: number }) {
  const { data: users, isLoading } = useUsers(true)
  const remove = useDeleteUser()
  const updateRole = useUpdateUserRole()

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-12 w-full" />
        ))}
      </div>
    )
  }

  if (!users || users.length === 0) {
    return <p className="text-sm text-muted-foreground">Пользователей нет.</p>
  }

  return (
    <ul className="divide-y divide-border/60 rounded-xl border">
      {users.map((user) => {
        const isSelf = user.id === currentUserId
        return (
          <li key={user.id} className="flex items-center gap-3 px-4 py-3">
            <UserAvatar name={user.username} className="size-8 text-xs" />
            <span className="min-w-0 flex-1 truncate font-medium">
              {user.username}
              {isSelf ? (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                  (вы)
                </span>
              ) : null}
            </span>
            <select
              className={selectClass}
              aria-label={`Роль пользователя ${user.username}`}
              value={user.role}
              disabled={isSelf || updateRole.isPending}
              title={isSelf ? 'Нельзя изменить свою роль' : 'Роль'}
              onChange={(event) =>
                updateRole.mutate({
                  id: user.id,
                  role: event.target.value as UserRole,
                })
              }
            >
              <option value="user">Пользователь</option>
              <option value="admin">Администратор</option>
            </select>
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              aria-label={`Удалить ${user.username}`}
              title={isSelf ? 'Нельзя удалить свою учётную запись' : 'Удалить'}
              disabled={isSelf || remove.isPending}
              onClick={() => {
                if (window.confirm(`Удалить пользователя ${user.username}?`)) {
                  remove.mutate(user.id)
                }
              }}
            >
              <Trash2 />
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
