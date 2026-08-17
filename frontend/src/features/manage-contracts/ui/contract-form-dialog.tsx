import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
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
import { toDisplayDate } from '@/shared/lib'
import { useAccounts, type Account } from '@/entities/account'
import {
  useCreateContract,
  useUpdateContract,
  type EmploymentContract,
} from '@/entities/employment-contract'
import { addDays, contractEndAfterMonths } from '../lib/contract-dates'

// Типовая длительность контракта в организации. Кнопка, а не автоподстановка:
// молчаливо заполненная дата окончания означала бы сохранённый трёхмесячный
// срок там, где кадровик оформлял полугодовой.
const PRESET_MONTHS = [3, 6, 12] as const

const NUMBER_MAX_LENGTH = 64
const NOTE_MAX_LENGTH = 1000

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

// Три роли одной формы. Различаются только тем, что уже известно на входе, —
// два почти одинаковых диалога разъехались бы через месяц.
type Mode =
  | { kind: 'create' }
  | { kind: 'edit'; contract: EmploymentContract }
  | { kind: 'extend'; contract: EmploymentContract }

function employeeLabel(account: Account): string {
  const name = account.fullName ?? account.username
  return account.position ? `${name} — ${account.position}` : name
}

function matchesQuery(account: Account, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  return (
    (account.fullName ?? '').toLowerCase().includes(needle) ||
    account.username.toLowerCase().includes(needle) ||
    (account.pin ?? '').includes(needle)
  )
}

export function ContractFormDialog({
  mode,
  trigger,
}: {
  mode: Mode
  trigger: ReactNode
}) {
  const accounts = useAccounts()
  const createContract = useCreateContract()
  const updateContract = useUpdateContract()

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [accountId, setAccountId] = useState(() => initialAccountId(mode))
  const [startDate, setStartDate] = useState(() => initialStart(mode))
  const [endDate, setEndDate] = useState(() => initialEnd(mode))
  const [number, setNumber] = useState(() => initialNumber(mode))
  const [note, setNote] = useState(() => initialNote(mode))

  const mutation = mode.kind === 'edit' ? updateContract : createContract

  // Сотрудник выбирается только при оформлении с нуля: перевесить срок на
  // другого человека — это не правка, а новый контракт.
  const employeeLocked = mode.kind !== 'create'
  const lockedEmployee =
    mode.kind === 'create'
      ? null
      : `${mode.contract.fullName ?? '—'} (${mode.contract.pssiName})`

  const candidates = useMemo(
    () =>
      (accounts.data ?? [])
        .filter((account) => account.isActive)
        .filter((account) => matchesQuery(account, query))
        .sort((first, second) =>
          employeeLabel(first).localeCompare(employeeLabel(second), 'ru'),
        ),
    [accounts.data, query],
  )

  const datesOutOfOrder =
    startDate !== '' && endDate !== '' && endDate < startDate
  const canSubmit =
    (employeeLocked || accountId !== '') &&
    startDate !== '' &&
    endDate !== '' &&
    !datesOutOfOrder &&
    !mutation.isPending

  function reset() {
    setQuery('')
    setAccountId(initialAccountId(mode))
    setStartDate(initialStart(mode))
    setEndDate(initialEnd(mode))
    setNumber(initialNumber(mode))
    setNote(initialNote(mode))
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

    if (mode.kind === 'edit') {
      updateContract.mutate(
        {
          id: mode.contract.id,
          payload: {
            startDate,
            endDate,
            number: trimmedNumber === '' ? null : trimmedNumber,
            note: trimmedNote === '' ? null : trimmedNote,
          },
        },
        closeOnSuccess,
      )
      return
    }

    createContract.mutate(
      {
        accountId:
          mode.kind === 'extend' ? mode.contract.accountId : Number(accountId),
        startDate,
        endDate,
        number: trimmedNumber === '' ? null : trimmedNumber,
        note: trimmedNote === '' ? null : trimmedNote,
      },
      closeOnSuccess,
    )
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
          {employeeLocked ? (
            <div className="space-y-1.5">
              <Label>Сотрудник</Label>
              <p className="rounded-lg border border-input px-3 py-2 text-sm">
                {lockedEmployee}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="contract-employee">Сотрудник</Label>
              <Input
                aria-label="Поиск сотрудника"
                placeholder="Поиск по ФИО или ПИН"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <select
                id="contract-employee"
                className={selectClass}
                value={accountId}
                disabled={accounts.isLoading}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">
                  {accounts.isLoading ? 'Загрузка…' : 'Выберите сотрудника'}
                </option>
                {candidates.map((account) => (
                  <option key={account.id} value={account.id}>
                    {employeeLabel(account)}
                  </option>
                ))}
              </select>
              {accounts.isError ? (
                <p className="text-xs text-destructive">
                  Не удалось загрузить список сотрудников.
                </p>
              ) : null}
              {!accounts.isLoading && !accounts.isError && candidates.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Никого не нашлось. Сотрудника сначала заводят в разделе
                  «Пользователи».
                </p>
              ) : null}
            </div>
          )}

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

function initialAccountId(mode: Mode): string {
  return mode.kind === 'create' ? '' : String(mode.contract.accountId)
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

function initialNumber(mode: Mode): string {
  return mode.kind === 'edit' ? (mode.contract.number ?? '') : ''
}

function initialNote(mode: Mode): string {
  return mode.kind === 'edit' ? (mode.contract.note ?? '') : ''
}
