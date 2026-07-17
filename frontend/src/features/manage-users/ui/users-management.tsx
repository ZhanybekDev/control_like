import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/shared/ui'
import { AddUserForm } from './add-user-form'
import { UsersList } from './users-list'

// Admin-only block: the full login list (with editable roles) plus a
// collapsible "add user" form.
export function UsersManagement({ currentUserId }: { currentUserId: number }) {
  const [adding, setAdding] = useState(false)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Пользователи</h2>
        <Button
          size="sm"
          variant={adding ? 'outline' : 'default'}
          onClick={() => setAdding((value) => !value)}
        >
          {adding ? <X /> : <Plus />}
          {adding ? 'Отмена' : 'Добавить'}
        </Button>
      </div>

      {adding ? (
        <div className="rounded-xl border p-4">
          <AddUserForm onSuccess={() => setAdding(false)} />
        </div>
      ) : null}

      <UsersList currentUserId={currentUserId} />
    </div>
  )
}
