import { useState, type FormEvent } from 'react'
import { Pencil, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Textarea,
} from '@/shared/ui'
import {
  useUpdateTask,
  type Task,
  type UpdateTaskPayload,
} from '@/entities/task'

// The date input wants YYYY-MM-DD; the API speaks ISO timestamps.
function toDateInput(deadline: string | null): string {
  return deadline ? new Date(deadline).toISOString().slice(0, 10) : ''
}

export function EditTaskDialog({ task }: { task: Task }) {
  const update = useUpdateTask(task.id)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description)
  const [deadline, setDeadline] = useState(toDateInput(task.deadline))

  // Re-seeded every time the dialog opens, not only when it closes: the page
  // refetches in the background, and a form still holding the values from mount
  // would silently revert somebody else's edit on save.
  function seedFromTask() {
    setTitle(task.title)
    setDescription(task.description)
    setDeadline(toDateInput(task.deadline))
    update.reset()
  }

  const canSubmit = title.trim().length > 0

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    // Only changed fields travel, so an untouched deadline is never rewritten
    // and an unchanged payload never reaches the API as an empty PATCH. An
    // emptied date field means «clear it», which the API spells as null —
    // building a Date from '' would throw instead.
    const deadlineChanged = deadline !== toDateInput(task.deadline)
    const payload: UpdateTaskPayload = {
      ...(title.trim() !== task.title ? { title: title.trim() } : {}),
      ...(description !== task.description ? { description } : {}),
      ...(deadlineChanged
        ? { deadline: deadline ? new Date(deadline).toISOString() : null }
        : {}),
    }
    if (Object.keys(payload).length === 0) {
      setOpen(false)
      return
    }

    update.mutate(payload, { onSuccess: () => setOpen(false) })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        seedFromTask()
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil />
          Изменить
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Изменить задание</DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-task-title">Название</Label>
            <Input
              id="edit-task-title"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-task-description">Описание</Label>
            <Textarea
              id="edit-task-description"
              value={description}
              maxLength={5000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-task-deadline">Срок</Label>
            <Input
              id="edit-task-deadline"
              type="date"
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </div>

          {update.isError ? (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {update.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Отмена
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit || update.isPending}>
              {update.isPending ? 'Сохраняю…' : 'Сохранить'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
