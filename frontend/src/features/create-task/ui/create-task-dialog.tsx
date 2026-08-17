import { useState, type FormEvent } from 'react'
import { Plus, TriangleAlert, UserPlus } from 'lucide-react'
import {
  Button,
  DatePicker,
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
import { useCurrentUser } from '@/entities/session'
import { useAssignableUsers } from '@/entities/user'
import { fromDateInputValue, useCreateTask } from '@/entities/task'

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

// The two directions a task can be created in. They differ only in which side
// the picked person occupies, so one component covers both rather than two
// near-identical dialogs drifting apart.
type Mode = 'given' | 'received'

const COPY = {
  given: {
    trigger: 'Создать задание',
    title: 'Новое задание',
    personLabel: 'Исполнитель',
    submit: 'Выдать',
  },
  received: {
    trigger: 'Мне выдали задание',
    title: 'Задание, выданное мне',
    personLabel: 'Кто выдал',
    submit: 'Записать',
  },
} as const

export function CreateTaskDialog({ mode }: { mode: Mode }) {
  const copy = COPY[mode]
  const { data: me } = useCurrentUser()
  const people = useAssignableUsers()
  const createTask = useCreateTask()

  const [open, setOpen] = useState(false)
  const [personId, setPersonId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [deadline, setDeadline] = useState('')

  // Neither direction makes sense with yourself on both sides.
  const candidates = (people.data ?? []).filter((user) => user.id !== me?.id)
  const canSubmit = personId !== '' && title.trim().length > 0

  function reset() {
    setPersonId('')
    setTitle('')
    setDescription('')
    setDeadline('')
    createTask.reset()
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit || !me) return

    const person = Number(personId)
    createTask.mutate(
      {
        assigneeId: mode === 'given' ? person : me.id,
        ...(mode === 'received' ? { assignedById: person } : {}),
        title: title.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(deadline ? { deadline: fromDateInputValue(deadline) } : {}),
      },
      {
        onSuccess: () => {
          reset()
          setOpen(false)
        },
      },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger asChild>
        <Button variant={mode === 'given' ? 'default' : 'outline'}>
          {mode === 'given' ? <Plus /> : <UserPlus />}
          {copy.trigger}
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-person">{copy.personLabel}</Label>
            <select
              id="task-person"
              className={selectClass}
              value={personId}
              disabled={people.isLoading || candidates.length === 0}
              onChange={(event) => setPersonId(event.target.value)}
            >
              <option value="">
                {people.isLoading ? 'Загрузка…' : 'Выберите человека'}
              </option>
              {candidates.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName ?? user.username}
                </option>
              ))}
            </select>
            {people.isError ? (
              <p className="text-xs text-destructive">
                Не удалось загрузить список людей.
              </p>
            ) : null}
            {!people.isLoading && !people.isError && candidates.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Кроме вас в системе пока никого нет.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-title">Название</Label>
            <Input
              id="task-title"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-description">Описание</Label>
            <Textarea
              id="task-description"
              value={description}
              maxLength={5000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-deadline">Срок</Label>
            <DatePicker
              id="task-deadline"
              className="w-full"
              allowEmpty
              value={deadline}
              onChange={setDeadline}
            />
          </div>

          {createTask.isError ? (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {createTask.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Отмена
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit || createTask.isPending}>
              {createTask.isPending ? 'Сохраняю…' : copy.submit}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
