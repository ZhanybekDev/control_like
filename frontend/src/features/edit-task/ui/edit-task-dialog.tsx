import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, TriangleAlert } from 'lucide-react'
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
import {
  fromDateInputValue,
  toDateInputValue,
  useUpdateTask,
  type Task,
  type UpdateTaskPayload,
} from '@/entities/task'

type Field = 'title' | 'description' | 'deadline'

export function EditTaskDialog({ task }: { task: Task }) {
  const { t } = useTranslation()
  const update = useUpdateTask(task.id)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description)
  const [deadline, setDeadline] = useState(toDateInputValue(task.deadline))
  // Which fields the user actually touched. Diffing against the live task
  // instead would resend an untouched field as an edit whenever the other side
  // changes it while this dialog is open.
  const [touched, setTouched] = useState<Set<Field>>(new Set())

  function edit(field: Field, apply: () => void) {
    apply()
    setTouched((current) => new Set(current).add(field))
  }

  // Re-seeded every time the dialog opens, not only when it closes: the page
  // refetches in the background, and a form still holding the values from mount
  // would silently revert somebody else's edit on save.
  function seedFromTask() {
    setTitle(task.title)
    setDescription(task.description)
    setDeadline(toDateInputValue(task.deadline))
    setTouched(new Set())
    update.reset()
  }

  const canSubmit = title.trim().length > 0

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    // Only fields the user touched travel. An emptied date field means «clear
    // it», which the API spells as null — building a Date from '' would throw.
    const payload: UpdateTaskPayload = {
      ...(touched.has('title') && title.trim() !== task.title
        ? { title: title.trim() }
        : {}),
      ...(touched.has('description') && description !== task.description
        ? { description }
        : {}),
      ...(touched.has('deadline') &&
      deadline !== toDateInputValue(task.deadline)
        ? { deadline: deadline ? fromDateInputValue(deadline) : null }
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
          {t('common.edit')}
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('misc.izmenitZadanie')}</DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-task-title">{t('mailings.name')}</Label>
            <Input
              id="edit-task-title"
              value={title}
              maxLength={200}
              onChange={(event) =>
                edit('title', () => setTitle(event.target.value))
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-task-description">{t('misc.opisanie')}</Label>
            <Textarea
              id="edit-task-description"
              value={description}
              maxLength={5000}
              rows={3}
              onChange={(event) =>
                edit('description', () => setDescription(event.target.value))
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-task-deadline">{t('contracts.columns.term')}</Label>
            <DatePicker
              id="edit-task-deadline"
              className="w-full"
              allowEmpty
              value={deadline}
              onChange={(next) => edit('deadline', () => setDeadline(next))}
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
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit || update.isPending}>
              {update.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
