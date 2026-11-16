import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarPlus, TriangleAlert } from 'lucide-react'
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Textarea,
} from '@/shared/ui'
import { toDisplayDate } from '@/shared/lib'
import {
  useExtendContract,
  type EmploymentContract,
} from '@/entities/employment-contract'
import { addDays, contractEndAfterMonths } from '../lib/contract-dates'

// Типовые сроки продления. Кнопка, а не автоподстановка: молчаливо
// заполненная дата означала бы трёхмесячное продление там, где кадровик
// оформлял полугодовое.
const PRESET_MONTHS = [3, 6, 12] as const

const NUMBER_MAX_LENGTH = 64
const NOTE_MAX_LENGTH = 1000

function ExtensionHistory({ contract }: { contract: EmploymentContract }) {
  const { t } = useTranslation()
  if (contract.extensions.length === 0) return null

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <h4 className="text-sm font-medium">
        {t('contracts.extendedHistory', { count: contract.extensions.length })}
      </h4>
      <ul className="space-y-1.5">
        {contract.extensions.map((extension) => (
          <li key={extension.id} className="text-xs text-muted-foreground">
            <span className="text-foreground">
              {toDisplayDate(extension.previousEndDate)} →{' '}
              {toDisplayDate(extension.newEndDate)}
            </span>
            {extension.number ? (
              <> · {t('contracts.supplementaryNumber', { number: extension.number })}</>
            ) : null}
            {extension.note ? <> · {extension.note}</> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Продление контракта.
 *
 * Второго контракта не заводит — меняет срок существующему и пишет строку в
 * историю. Прежний порядок оставлял старую запись с датой окончания в прошлом
 * и без расторжения, то есть «просроченной» навсегда: она не уходила из
 * счётчика и попадала в ежедневную сводку каждый день.
 *
 * Данных человека форма не спрашивает: он тот же. Это заодно чинит и старую
 * беду — прежняя форма требовала данные, которых нет у контрактов,
 * перенесённых из кадрового списка, и кнопка у них не оживала.
 */
export function ExtendContractDialog({
  contract,
  trigger,
}: {
  contract: EmploymentContract
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const extend = useExtendContract()
  const [open, setOpen] = useState(false)
  const [newEndDate, setNewEndDate] = useState('')
  const [number, setNumber] = useState('')
  const [note, setNote] = useState('')

  // Новый срок обязан быть позже текущего — сервер откажет, и доводить до
  // отказа незачем.
  const tooEarly = newEndDate !== '' && newEndDate <= contract.endDate
  const canSubmit = newEndDate !== '' && !tooEarly && !extend.isPending

  function close(): void {
    setNewEndDate('')
    setNumber('')
    setNote('')
    extend.reset()
    setOpen(false)
  }

  function onSubmit(event: FormEvent): void {
    event.preventDefault()
    if (!canSubmit) return
    const trimmedNumber = number.trim()
    const trimmedNote = note.trim()
    extend.mutate(
      {
        id: contract.id,
        payload: {
          newEndDate,
          number: trimmedNumber === '' ? null : trimmedNumber,
          note: trimmedNote === '' ? null : trimmedNote,
        },
      },
      { onSuccess: close },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('contracts.prodlitKontrakt')}</DialogTitle>
          <DialogDescription>
            {t('contracts.termUntil', {
              name: contract.fullName,
              date: toDisplayDate(contract.endDate),
            })}{' '}
            {t('contracts.sameContract')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <ExtensionHistory contract={contract} />

          <div className="space-y-1.5">
            <Label htmlFor="extend-until">{t('contracts.prodlitDo')}</Label>
            <DatePicker
              id="extend-until"
              className="w-full"
              invalid={tooEarly}
              value={newEndDate}
              onChange={setNewEndDate}
            />
            {/* Пресеты считаются от СЛЕДУЮЩЕГО дня после текущего конца: срок
                продлевают со дня, когда прежний истёк, а не с самого дня
                окончания. */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">{t('contracts.prodlitNa')}</span>
              {PRESET_MONTHS.map((months) => (
                <Button
                  key={months}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setNewEndDate(
                      contractEndAfterMonths(
                        addDays(contract.endDate, 1),
                        months,
                      ),
                    )
                  }
                >
                  {t('contracts.monthsShort', { count: months })}
                </Button>
              ))}
            </div>
            {tooEarly ? (
              <p className="text-sm text-destructive">
                {t('contracts.newTermTooEarly', {
                  date: toDisplayDate(contract.endDate),
                })}{' '}
                {t('contracts.shorteningViaEdit')}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="extend-number">{t('contracts.nomerDopolnitelnogoSoglasheniya')}</Label>
            <Input
              id="extend-number"
              maxLength={NUMBER_MAX_LENGTH}
              value={number}
              onChange={(event) => setNumber(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="extend-note">{t('contracts.primechanie')}</Label>
            <Textarea
              id="extend-note"
              maxLength={NOTE_MAX_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          {extend.isError ? (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {extend.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              <CalendarPlus />
              {t('contracts.actions.extendShort')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
