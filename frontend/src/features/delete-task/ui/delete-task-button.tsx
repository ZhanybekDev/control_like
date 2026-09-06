import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Trash2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { useDeleteTask, type Task } from '@/entities/task'

// Deletion takes the comments with it (FK cascade) and cannot be undone, so it
// asks first and says what will be lost.
export function DeleteTaskButton({ task }: { task: Task }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const remove = useDeleteTask(task.id)
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive">
          <Trash2 />
          {t('common.delete')}
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('misc.udalitZadanie')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            «{task.title}» будет удалено вместе с обсуждением. Отменить это
            нельзя.
          </p>

          {remove.isError ? (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {remove.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              variant="outline"
              className="text-destructive"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => navigate('/tasks', { replace: true }),
                })
              }
            >
              {remove.isPending ? 'Удаляю…' : 'Удалить'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
