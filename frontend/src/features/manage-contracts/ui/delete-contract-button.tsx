import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { toDisplayDate } from '@/shared/lib'
import {
  useDeleteContract,
  type EmploymentContract,
} from '@/entities/employment-contract'

/**
 * Удаление контракта — для ошибочно заведённых строк, а не для закрытия срока.
 *
 * Спрашивает и называет, что именно исчезнет: закончившийся контракт правильнее
 * оставить в реестре, а расторгнутый — расторгнуть, и обе эти кнопки рядом.
 */
export function DeleteContractButton({
  contract,
  trigger,
}: {
  contract: EmploymentContract
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const remove = useDeleteContract()
  const [open, setOpen] = useState(false)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) remove.reset()
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('contracts.udalitKontrakt')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Контракт {contract.fullName ?? '—'} на срок{' '}
            {toDisplayDate(contract.startDate)} —{' '}
            {toDisplayDate(contract.endDate)} исчезнет из реестра. Отменить это
            нельзя. Если срок закончился досрочно — используйте «Расторгнуть»,
            так запись останется.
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
                remove.mutate(contract.id, { onSuccess: () => setOpen(false) })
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
