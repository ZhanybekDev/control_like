import { useState, type FormEvent, type ReactNode } from 'react'
import { CalendarPlus, TriangleAlert } from 'lucide-react'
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
  toDisplayDate,
} from '@/shared/lib'
import {
  useCreateContract,
  useUpdateContract,
  type EmploymentContract,
} from '@/entities/employment-contract'
import { addDays, contractEndAfterMonths } from '../lib/contract-dates'

// Типовые сроки контракта в организации. Кнопка, а не автоподстановка:
// молчаливо заполненная дата окончания означала бы сохранённый трёхмесячный
// срок там, где кадровик оформлял полугодовой.
const PRESET_MONTHS = [3, 6, 12] as const

const NUMBER_MAX_LENGTH = 64
const NOTE_MAX_LENGTH = 1000

// Три роли одной формы. Различаются только тем, что уже известно на входе, —
// два почти одинаковых диалога разъехались бы через месяц.
type Mode =
  | { kind: 'create' }
  | { kind: 'edit'; contract: EmploymentContract }
  | { kind: 'extend'; contract: EmploymentContract }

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
    mode.kind === 'edit'
      ? 'Изменить контракт'
      : mode.kind === 'extend'
        ? 'Продлить контракт'
        : 'Оформить контракт'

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
          {mode.kind === 'extend' ? (
            <DialogDescription>
              Прежний контракт заканчивается{' '}
              {toDisplayDate(mode.contract.terminatedOn ?? mode.contract.endDate)}
              . Новый начинается со следующего дня.
            </DialogDescription>
          ) : null}
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="contract-name">ФИО</Label>
            <Input
              id="contract-name"
              value={fullName}
              maxLength={200}
              placeholder="Иванов И.И."
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-pin">ПИН</Label>
            <Input
              id="contract-pin"
              value={pin}
              inputMode="numeric"
              placeholder="14 цифр"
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
            <Label htmlFor="contract-position">Должность</Label>
            <Input
              id="contract-position"
              value={position}
              maxLength={300}
              onChange={(event) => setPosition(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-district">Район</Label>
            <Input
              id="contract-district"
              value={district}
              maxLength={200}
              onChange={(event) => setDistrict(event.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="contract-start">Действует с</Label>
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
              <span className="text-xs text-muted-foreground">Срок:</span>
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
              Дата окончания раньше даты начала контракта.
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="contract-number">Номер договора</Label>
            <Input
              id="contract-number"
              value={number}
              maxLength={NUMBER_MAX_LENGTH}
              onChange={(event) => setNumber(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-note">Примечание</Label>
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
                Отмена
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

/**
 * Значение поля на входе.
 *
 * При правке — то, что уже записано. При продлении — то же, кроме дат: человек
 * тот же, меняется только срок, и перебивать ФИО с ПИНом заново незачем.
 */
function initial(
  mode: Mode,
  field: 'fullName' | 'pin' | 'position' | 'district' | 'number' | 'note',
): string {
  if (mode.kind === 'create') return ''
  // Номер договора у продления свой — прежний относится к прежнему сроку.
  if (mode.kind === 'extend' && field === 'number') return ''
  return mode.contract[field] ?? ''
}

function initialStart(mode: Mode): string {
  if (mode.kind === 'edit') return mode.contract.startDate
  if (mode.kind === 'extend') {
    // Следующий день после фактического конца прежнего: тот же день был бы
    // пересечением, и сервер отказал бы.
    return addDays(mode.contract.terminatedOn ?? mode.contract.endDate, 1)
  }
  return ''
}

function initialEnd(mode: Mode): string {
  return mode.kind === 'edit' ? mode.contract.endDate : ''
}
