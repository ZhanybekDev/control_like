import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarPlus, Pencil, Search, Trash2, XCircle } from 'lucide-react'
import {
  Button,
  DEFAULT_PAGE_SIZE,
  Input,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowNumberCell,
  TableRowNumberHead,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/shared/ui'
import { cn, toDisplayDate } from '@/shared/lib'
import {
  CONTRACT_STATUS_LABEL_KEYS,
  remainingLabel,
  useContracts,
  type ContractStatus,
  missingContractFields,
  type EmploymentContract,
} from '@/entities/employment-contract'
import {
  ContractFormDialog,
  ContractStatusBadge,
  DeleteContractButton,
  ExtendContractDialog,
  TerminateContractDialog,
} from '@/features/manage-contracts'

// Порядок фильтра — от «требует действия» к «уже неважно». Просроченные первыми
// не случайно: ради них весь раздел и существует.
const FILTERS: { value: ContractStatus | 'all'; labelKey: string }[] = [
  { value: 'all', labelKey: 'contracts.filter.all' },
  { value: 'expired', labelKey: CONTRACT_STATUS_LABEL_KEYS.expired },
  { value: 'expiring', labelKey: CONTRACT_STATUS_LABEL_KEYS.expiring },
  { value: 'active', labelKey: CONTRACT_STATUS_LABEL_KEYS.active },
  { value: 'upcoming', labelKey: CONTRACT_STATUS_LABEL_KEYS.upcoming },
  { value: 'terminated', labelKey: CONTRACT_STATUS_LABEL_KEYS.terminated },
]

const COLUMN_COUNT = 7

function matchesQuery(contract: EmploymentContract, query: string): boolean {
  if (!query) return true
  return [
    contract.fullName,
    contract.district,
    contract.position,
    contract.pin,
    contract.number,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(query.toLowerCase())
}

/**
 * Пробел в перенесённой из кадрового списка строке.
 *
 * Прочерк выглядел бы как «здесь ничего и не должно быть», а поле обязательное:
 * пока оно пусто, человека нельзя отличить от однофамильца и нельзя проверить
 * пересечение сроков. Пометка превращает реестр в список того, что надо
 * дозаполнить.
 */
function MissingField({ label }: { label: string }) {
  return (
    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-300">
      {label}
    </span>
  )
}

/**
 * Подпись к кнопке действия.
 *
 * Подсказка висит на обёртке, а не на самой кнопке: кнопка внутри — это
 * `DialogTrigger asChild`, и второй `asChild` поверх него подменил бы обработчик
 * открытия диалога. Обёртка же остаётся обычным элементом, и наведение ловится
 * на ней.
 */
function RowAction({
  hint,
  children,
}: {
  hint: string
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{children}</span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Кнопка продления. Пока в договоре не хватает данных — не открывается и
 * говорит, чего именно не хватает и где это заполнить.
 *
 * Кнопка помечена `aria-disabled`, а не `disabled`: браузер не шлёт события
 * наведения на отключённый элемент, и подсказка — единственное, что объясняет
 * причину, — до человека бы не дошла. Ровно на этом кадровик и спотыкался
 * раньше: кнопка была серой и молчала.
 */
function ExtendAction({ contract }: { contract: EmploymentContract }) {
  const { t } = useTranslation()
  const missing = missingContractFields(contract)

  if (missing.length > 0) {
    return (
      <RowAction
        hint={t('contracts.actions.fillFirst', { fields: missing.join(', ') })}
      >
        <Button
          variant="outline"
          size="sm"
          aria-disabled
          className="opacity-50"
          aria-label={t('contracts.actions.cannotExtend', {
            fields: missing.join(', '),
          })}
          onClick={(event) => event.preventDefault()}
        >
          <CalendarPlus />
          {t('contracts.actions.extendShort')}
        </Button>
      </RowAction>
    )
  }

  return (
    <RowAction hint={t('contracts.actions.extend')}>
      <ExtendContractDialog
        contract={contract}
        trigger={
          <Button variant="outline" size="sm">
            <CalendarPlus />
            {t('contracts.actions.extendShort')}
          </Button>
        }
      />
    </RowAction>
  )
}

export function ContractsTable() {
  const { t } = useTranslation()
  const { data: contracts, isLoading } = useContracts()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<ContractStatus | 'all'>('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)

  const filtered = useMemo(
    () =>
      (contracts ?? [])
        .filter((contract) => status === 'all' || contract.status === status)
        .filter((contract) => matchesQuery(contract, query)),
    [contracts, query, status],
  )

  // Любая смена фильтра возвращает на первую страницу — иначе человек остаётся
  // на странице, которой в новой выборке уже нет.
  const setQueryFromStart = (value: string) => {
    setQuery(value)
    setPage(1)
  }
  const setStatusFromStart = (value: ContractStatus | 'all') => {
    setStatus(value)
    setPage(1)
  }
  const setPageSizeFromStart = (value: number) => {
    setPageSize(value)
    setPage(1)
  }

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize)

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQueryFromStart(event.target.value)}
            placeholder={t('contracts.searchPlaceholder')}
            className="pl-8"
            aria-label={t('contracts.searchLabel')}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((filter) => (
            <Button
              key={filter.value}
              type="button"
              size="sm"
              variant={status === filter.value ? 'default' : 'outline'}
              onClick={() => setStatusFromStart(filter.value)}
            >
              {t(filter.labelKey)}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableRowNumberHead />
              <TableHead>{t('activity.summary.employee')}</TableHead>
              <TableHead>{t('accounts.filters.subdivision')}</TableHead>
              <TableHead>{t('fields.pin')}</TableHead>
              <TableHead>{t('contracts.columns.term')}</TableHead>
              <TableHead>{t('contracts.columns.left')}</TableHead>
              <TableHead className="text-right">{t('accounts.columns.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              [0, 1, 2, 3, 4].map((index) => (
                <TableRow key={index}>
                  <TableCell colSpan={COLUMN_COUNT}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={COLUMN_COUNT}
                  className="py-10 text-center text-muted-foreground"
                >
                  {contracts && contracts.length > 0
                    ? t('contracts.emptyFiltered')
                    : t('contracts.empty')}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((contract, index) => (
                <TableRow key={contract.id}>
                  {/* Номер сквозной по выборке, а не по странице: на второй
                      странице «1, 2, 3» ничего не сообщает — по нему нельзя ни
                      сослаться на строку, ни понять, сколько уже просмотрено. */}
                  <TableRowNumberCell>{start + index + 1}</TableRowNumberCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-medium">{contract.fullName}</span>
                      <span className="text-xs text-muted-foreground">
                        {contract.position ?? t('contracts.noPosition')}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {contract.district ?? <MissingField label={t('contracts.noDistrict')} />}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {contract.pin ?? <MissingField label={t('contracts.noPin')} />}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <div className="flex flex-col">
                      <span>
                        {toDisplayDate(contract.startDate)} —{' '}
                        {toDisplayDate(contract.endDate)}
                      </span>
                      {contract.terminatedOn ? (
                        <span className="text-xs text-muted-foreground">
                          расторгнут {toDisplayDate(contract.terminatedOn)}
                        </span>
                      ) : null}
                      {contract.number ? (
                        <span className="text-xs text-muted-foreground">
                          № {contract.number}
                        </span>
                      ) : null}
                      {/* Срок в строке — весь срок службы, включая продления.
                          Без этой отметки не видно, что за ним стоит не один
                          документ, а несколько. */}
                      {contract.extensions.length > 0 ? (
                        <span className="text-xs text-muted-foreground">
                          продлевался {contract.extensions.length}{' '}
                          {t('contracts.extendedTimes', { count: contract.extensions.length })}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <ContractStatusBadge status={contract.status} />
                      <span
                        className={cn(
                          'text-xs',
                          contract.status === 'expired'
                            ? 'text-destructive'
                            : 'text-muted-foreground',
                        )}
                      >
                        {remainingLabel(contract.status, contract.daysLeft)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1.5">
                      <ExtendAction contract={contract} />
                      {contract.terminatedOn === null ? (
                        <RowAction hint={t('contracts.actions.terminate')}>
                          <TerminateContractDialog
                            contract={contract}
                            trigger={
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-destructive"
                                aria-label={`Расторгнуть контракт: ${contract.fullName ?? contract.id}`}
                              >
                                <XCircle />
                              </Button>
                            }
                          />
                        </RowAction>
                      ) : null}
                      <RowAction hint={t('contracts.actions.edit')}>
                        <ContractFormDialog
                          mode={{ kind: 'edit', contract }}
                          trigger={
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={`Изменить контракт: ${contract.fullName ?? contract.id}`}
                            >
                              <Pencil />
                            </Button>
                          }
                        />
                      </RowAction>
                      <RowAction hint={t('contracts.actions.delete')}>
                        <DeleteContractButton
                          contract={contract}
                          trigger={
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-destructive"
                              aria-label={`Удалить контракт: ${contract.fullName ?? contract.id}`}
                            >
                              <Trash2 />
                            </Button>
                          }
                        />
                      </RowAction>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {filtered.length > 0 ? (
        <Pagination
          page={currentPage}
          pageCount={pageCount}
          pageSize={pageSize}
          rangeStart={start + 1}
          rangeEnd={Math.min(start + pageSize, filtered.length)}
          total={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSizeFromStart}
        />
      ) : null}
    </div>
  )
}
