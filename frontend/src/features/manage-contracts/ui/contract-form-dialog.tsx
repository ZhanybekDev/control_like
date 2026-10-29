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
  useToast,
} from '@/shared/ui'
import { toDisplayDate } from '@/shared/lib'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  useCreateContract,
  useUpdateAndExtendContract,
  useUpdateContract,
  type EmploymentContract,
} from '@/entities/employment-contract'
import { addDays, contractEndAfterMonths } from '../lib/contract-dates'

// Типовые сроки контракта в организации. Кнопка, а не автоподстановка:
// молчаливо заполненная дата окончания означала бы сохранённый трёхмесячный
// срок там, где кадровик оформлял полугодовой.
const PRESET_MONTHS = [3, 6, 9] as const

const NUMBER_MAX_LENGTH = 64
const NOTE_MAX_LENGTH = 1000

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
  const { t } = useTranslation()
  const { toast } = useToast()
  const createContract = useCreateContract()
  const updateContract = useUpdateContract()
  const updateAndExtendContract = useUpdateAndExtendContract()

  const [open, setOpen] = useState(false)
  const [fullName, setFullName] = useState(() => initial(mode, 'fullName'))
  const [position, setPosition] = useState(() => initial(mode, 'position'))
  const [district, setDistrict] = useState(() => initial(mode, 'district'))
  const [startDate, setStartDate] = useState(() => initialStart(mode))
  const [endDate, setEndDate] = useState(() => initialEnd(mode))
  const [number, setNumber] = useState(() => initialDocumentField(mode, 'number'))
  const [note, setNote] = useState(() => initialDocumentField(mode, 'note'))

  const mutation =
    mode.kind === 'edit'
      ? updateContract
      : mode.kind === 'extend'
        ? updateAndExtendContract
        : createContract

  const datesOutOfOrder =
    startDate !== '' && endDate !== '' && endDate < startDate
  const extensionTooEarly =
    mode.kind === 'extend' && endDate !== '' && endDate <= mode.contract.endDate

  const canSubmit =
    fullName.trim() !== '' &&
    position.trim() !== '' &&
    district.trim() !== '' &&
    startDate !== '' &&
    endDate !== '' &&
    !datesOutOfOrder &&
    !extensionTooEarly &&
    (mode.kind !== 'extend' || mode.contract.terminatedOn === null) &&
    !mutation.isPending

  function reset() {
    setFullName(initial(mode, 'fullName'))
    setPosition(initial(mode, 'position'))
    setDistrict(initial(mode, 'district'))
    setStartDate(initialStart(mode))
    setEndDate(initialEnd(mode))
    setNumber(initialDocumentField(mode, 'number'))
    setNote(initialDocumentField(mode, 'note'))
    createContract.reset()
    updateContract.reset()
    updateAndExtendContract.reset()
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (mutation.isPending) return
    if (mode.kind === 'extend' && !canSubmit) {
      const description =
        mode.contract.terminatedOn !== null
          ? t('contracts.validation.terminated')
          : fullName.trim() === '' || position.trim() === '' || district.trim() === ''
            ? t('contracts.validation.requiredFields')
            : endDate === ''
              ? t('contracts.validation.endDateRequired')
              : t('contracts.validation.endDateTooEarly', {
                  date: toDisplayDate(mode.contract.endDate),
                })
      toast({
        title: t('contracts.toast.error'),
        description,
        variant: 'destructive',
      })
      return
    }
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
    if (mode.kind === 'extend') {
      updateAndExtendContract.mutate(
        {
          id: mode.contract.id,
          update: {
            fullName: payload.fullName,
            position: payload.position,
            district: payload.district,
            startDate: payload.startDate,
          },
          extension: {
            newEndDate: endDate,
            number: payload.number,
            note: payload.note,
          },
        },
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
        ? t('contracts.prodlitKontrakt')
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

      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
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
            <Label htmlFor="contract-position">{t('fields.position')}</Label>
            <ConfigOptionSelect
              id="contract-position"
              category="position"
              value={position}
              onChange={setPosition}
              ariaLabel={t('fields.position')}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-district">{t('accounts.filters.subdivision')}</Label>
            <ConfigOptionSelect
              id="contract-district"
              category="subdivision"
              value={district}
              onChange={setDistrict}
              ariaLabel={t('accounts.filters.subdivision')}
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
                  onClick={() =>
                    setEndDate(
                      contractEndAfterMonths(
                        mode.kind === 'extend'
                          ? addDays(mode.contract.endDate, 1)
                          : startDate,
                        months,
                      ),
                    )
                  }
                >
                  {months} мес.
                </Button>
              ))}
            </div>
          ) : null}

          {datesOutOfOrder || extensionTooEarly ? (
            <p className="text-xs text-destructive">
              {t('contracts.dataOkonchaniyaRansheDaty')}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="contract-number">
              {mode.kind === 'extend'
                ? t('contracts.nomerDopolnitelnogoSoglasheniya')
                : t('contracts.nomerDogovora')}
            </Label>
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
            <Button
              type="submit"
              disabled={mode.kind === 'extend' ? false : !canSubmit}
              aria-busy={mutation.isPending}
            >
              <CalendarPlus />
              {mode.kind === 'edit'
                ? 'Сохранить'
                : mode.kind === 'extend'
                  ? t('contracts.actions.extendShort')
                  : 'Оформить'}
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
  field: 'fullName' | 'position' | 'district' | 'number' | 'note',
): string {
  return mode.kind === 'create' ? '' : (mode.contract[field] ?? '')
}

function initialDocumentField(
  mode: Mode,
  field: 'number' | 'note',
): string {
  if (mode.kind === 'create') return ''
  if (mode.kind === 'extend') return ''
  return mode.contract[field] ?? ''
}

function initialStart(mode: Mode): string {
  return mode.kind === 'create' ? '' : mode.contract.startDate
}

function initialEnd(mode: Mode): string {
  return mode.kind === 'create' ? '' : mode.contract.endDate
}
