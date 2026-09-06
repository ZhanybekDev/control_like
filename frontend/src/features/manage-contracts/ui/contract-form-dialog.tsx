import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarPlus, TriangleAlert } from 'lucide-react'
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
  formatPinInput,
  isValidPin,
  normalizePin,
  pinProblemMessage,
  pinProblemOf,
} from '@/shared/lib'
import {
  useCreateContract,
  useUpdateContract,
  type EmploymentContract,
} from '@/entities/employment-contract'
import { contractEndAfterMonths } from '../lib/contract-dates'

// Типовые сроки контракта в организации. Кнопка, а не автоподстановка:
// молчаливо заполненная дата окончания означала бы сохранённый трёхмесячный
// срок там, где кадровик оформлял полугодовой.
const PRESET_MONTHS = [3, 6, 12] as const

const NUMBER_MAX_LENGTH = 64
const NOTE_MAX_LENGTH = 1000

// Две роли одной формы. Продление здесь больше не живёт: оно не заводит
// контракт, а меняет срок существующему, и данных человека не спрашивает —
// см. ExtendContractDialog.
type Mode =
  | { kind: 'create' }
  | { kind: 'edit'; contract: EmploymentContract }

/**
 * Данные человека кадровик вводит руками, а не выбирает из списка: контрактник
 * в системе не заводится, доступа к приложению у него нет, и выбирать было бы
 * не из кого.
 */
export function ContractFormDialog({
  mode,
  trigger,
}: {
  mode: Mode
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const createContract = useCreateContract()
  const updateContract = useUpdateContract()

  const [open, setOpen] = useState(false)
  const [fullName, setFullName] = useState(() => initial(mode, 'fullName'))
  const [pin, setPin] = useState(() => initial(mode, 'pin'))
  const [position, setPosition] = useState(() => initial(mode, 'position'))
  const [district, setDistrict] = useState(() => initial(mode, 'district'))
  const [startDate, setStartDate] = useState(() => initialStart(mode))
  const [endDate, setEndDate] = useState(() => initialEnd(mode))
  const [number, setNumber] = useState(() => initial(mode, 'number'))
  const [note, setNote] = useState(() => initial(mode, 'note'))

  const mutation = mode.kind === 'edit' ? updateContract : createContract

  const pinDigits = normalizePin(pin)
  const pinProblem = pinDigits === '' ? null : pinProblemOf(pinDigits)
  const pinValid = isValidPin(pinDigits)
  const datesOutOfOrder =
    startDate !== '' && endDate !== '' && endDate < startDate

  const canSubmit =
    fullName.trim() !== '' &&
    pinValid &&
    position.trim() !== '' &&
    district.trim() !== '' &&
    startDate !== '' &&
    endDate !== '' &&
    !datesOutOfOrder &&
    !mutation.isPending

  function reset() {
    setFullName(initial(mode, 'fullName'))
    setPin(initial(mode, 'pin'))
    setPosition(initial(mode, 'position'))
    setDistrict(initial(mode, 'district'))
    setStartDate(initialStart(mode))
    setEndDate(initialEnd(mode))
    setNumber(initial(mode, 'number'))
    setNote(initial(mode, 'note'))
    createContract.reset()
    updateContract.reset()
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    const closeOnSuccess = {
      onSuccess: () => {
        reset()
        setOpen(false)
      },
    }
    const trimmedNumber = number.trim()
    const trimmedNote = note.trim()
    const payload = {
      fullName: fullName.trim(),
      pin: pinDigits,
      position: position.trim(),
      district: district.trim(),
      startDate,
      endDate,
      number: trimmedNumber === '' ? null : trimmedNumber,
      note: trimmedNote === '' ? null : trimmedNote,
    }

    if (mode.kind === 'edit') {
      updateContract.mutate(
        { id: mode.contract.id, payload },
        closeOnSuccess,
      )
      return
    }
    createContract.mutate(payload, closeOnSuccess)
  }

  const title =
    mode.kind === 'edit' ? 'Изменить контракт' : 'Оформить контракт'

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
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="contract-name">{t('fields.fio')}</Label>
            <Input
              id="contract-name"
              value={fullName}
              maxLength={200}
              placeholder={t('contracts.namePlaceholder')}
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-pin">{t('fields.pin')}</Label>
            <Input
              id="contract-pin"
              value={pin}
              inputMode="numeric"
              placeholder={t('fields.pinPlaceholder')}
              aria-invalid={pinProblem !== null}
              onChange={(event) => setPin(formatPinInput(event.target.value))}
            />
            {pinProblem !== null ? (
              <p className="text-xs text-destructive">
                {pinProblemMessage(pinProblem)}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-position">{t('fields.position')}</Label>
            <Input
              id="contract-position"
              value={position}
              maxLength={300}
              onChange={(event) => setPosition(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-district">{t('accounts.filters.subdivision')}</Label>
            <Input
              id="contract-district"
              value={district}
              maxLength={200}
              onChange={(event) => setDistrict(event.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="contract-start">{t('contracts.deystvuetS')}</Label>
              <DatePicker
                id="contract-start"
                className="w-full"
                value={startDate}
                onChange={setStartDate}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contract-end">по</Label>
              <DatePicker
                id="contract-end"
                className="w-full"
                invalid={datesOutOfOrder}
                value={endDate}
                onChange={setEndDate}
              />
            </div>
          </div>

          {startDate !== '' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{t('contracts.srok')}</span>
              {PRESET_MONTHS.map((months) => (
                <Button
                  key={months}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEndDate(contractEndAfterMonths(startDate, months))}
                >
                  {months} мес.
                </Button>
              ))}
            </div>
          ) : null}

          {datesOutOfOrder ? (
            <p className="text-xs text-destructive">
              {t('contracts.dataOkonchaniyaRansheDaty')}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="contract-number">{t('contracts.nomerDogovora')}</Label>
            <Input
              id="contract-number"
              value={number}
              maxLength={NUMBER_MAX_LENGTH}
              onChange={(event) => setNumber(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-note">{t('contracts.primechanie')}</Label>
            <Textarea
              id="contract-note"
              value={note}
              rows={2}
              maxLength={NOTE_MAX_LENGTH}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          {mutation.isError ? (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {mutation.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              <CalendarPlus />
              {mode.kind === 'edit' ? 'Сохранить' : 'Оформить'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Значение поля на входе: при правке — то, что уже записано. */
function initial(
  mode: Mode,
  field: 'fullName' | 'pin' | 'position' | 'district' | 'number' | 'note',
): string {
  return mode.kind === 'create' ? '' : (mode.contract[field] ?? '')
}

function initialStart(mode: Mode): string {
  return mode.kind === 'edit' ? mode.contract.startDate : ''
}

function initialEnd(mode: Mode): string {
  return mode.kind === 'edit' ? mode.contract.endDate : ''
}
