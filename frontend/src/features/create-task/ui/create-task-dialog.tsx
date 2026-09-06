import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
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
  SearchableSelect,
  Textarea,
} from '@/shared/ui'
import { useCurrentUser } from '@/entities/session'
import { useAssignableUsers } from '@/entities/user'
import { fromDateInputValue, useCreateTask } from '@/entities/task'


// The two directions a task can be created in. They differ only in which side
// the picked person occupies, so one component covers both rather than two
// near-identical dialogs drifting apart.
type Mode = 'given' | 'received'

// Ключи перевода: таблица объявлена вне компонента, где `t()` ещё нет.
const COPY = {
  given: {
    trigger: 'tasks.create.given.trigger',
    title: 'tasks.create.given.title',
    personLabel: 'tasks.create.given.person',
    submit: 'tasks.create.given.submit',
  },
  received: {
    trigger: 'tasks.create.received.trigger',
    title: 'tasks.create.received.title',
    personLabel: 'tasks.create.received.person',
    submit: 'tasks.create.received.submit',
  },
} as const

export function CreateTaskDialog({ mode }: { mode: Mode }) {
  const { t } = useTranslation()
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
          {t(copy.trigger)}
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(copy.title)}</DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-person">{t(copy.personLabel)}</Label>
            <SearchableSelect
              id="task-person"
              value={personId}
              onChange={setPersonId}
              disabled={candidates.length === 0}
              loading={people.isLoading}
              placeholder={t('tasks.create.pickPerson')}
              searchPlaceholder={t('activity.summary.searchName')}
              emptyMessage={t('tasks.create.nobodyFound')}
              options={candidates.map((user) => ({
                value: String(user.id),
                label: user.fullName ?? user.username,
              }))}
            />
            {people.isError ? (
              <p className="text-xs text-destructive">
                {t('tasks.create.loadFailed')}
              </p>
            ) : null}
            {!people.isLoading && !people.isError && candidates.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t('tasks.create.onlyYou')}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-title">{t('mailings.name')}</Label>
            <Input
              id="task-title"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-description">{t('misc.opisanie')}</Label>
            <Textarea
              id="task-description"
              value={description}
              maxLength={5000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-deadline">{t('contracts.columns.term')}</Label>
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
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit || createTask.isPending}>
              {createTask.isPending ? t('common.saving') : t(copy.submit)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
