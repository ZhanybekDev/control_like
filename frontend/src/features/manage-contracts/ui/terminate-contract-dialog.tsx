import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import {
  Button,
  DatePicker,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
  Textarea,
} from '@/shared/ui'
import { toDisplayDate, todayValue } from '@/shared/lib'
import {
  useTerminateContract,
  type EmploymentContract,
} from '@/entities/employment-contract'

const REASON_MAX_LENGTH = 500

/**
 * Досрочное расторжение.
 *
 * Строка контракта остаётся: реестр обязан помнить, что контракт был, — иначе
 * расторжение неотличимо от «его никогда не оформляли».
 */
export function TerminateContractDialog({
  contract,
  trigger,
}: {
  contract: EmploymentContract
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const terminate = useTerminateContract()
  const [open, setOpen] = useState(false)
  const [terminatedOn, setTerminatedOn] = useState(() => todayValue())
  const [reason, setReason] = useState('')

  const tooEarly = terminatedOn !== '' && terminatedOn < contract.startDate
  const canSubmit = terminatedOn !== '' && !tooEarly && !terminate.isPending

  function reset() {
    setTerminatedOn(todayValue())
    setReason('')
    terminate.reset()
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    const trimmed = reason.trim()
    terminate.mutate(
      {
        id: contract.id,
        payload: {
          terminatedOn,
          terminationReason: trimmed === '' ? null : trimmed,
        },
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
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('contracts.rastorgnutKontrakt')}</DialogTitle>
          <DialogDescription>
            {t('contracts.termRange', {
              name: contract.fullName ?? '—',
              start: toDisplayDate(contract.startDate),
              end: toDisplayDate(contract.endDate),
            })}{' '}
            {t('contracts.periodFreed')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="terminate-date">{t('contracts.dataRastorzheniya')}</Label>
            <DatePicker
              id="terminate-date"
              className="w-full"
              invalid={tooEarly}
              value={terminatedOn}
              onChange={setTerminatedOn}
            />
            {tooEarly ? (
              <p className="text-xs text-destructive">
                {t('contracts.dataRastorzheniyaRansheNachala')}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="terminate-reason">{t('contracts.osnovanie')}</Label>
            <Textarea
              id="terminate-reason"
              value={reason}
              rows={2}
              maxLength={REASON_MAX_LENGTH}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          {terminate.isError ? (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {terminate.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive" disabled={!canSubmit}>
              {t('contracts.rastorgnut')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
