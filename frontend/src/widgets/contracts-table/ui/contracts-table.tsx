import { useMemo, useState, type ReactNode } from 'react'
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
  CONTRACT_STATUS_LABELS,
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
const FILTERS: { value: ContractStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'expired', label: CONTRACT_STATUS_LABELS.expired },
  { value: 'expiring', label: CONTRACT_STATUS_LABELS.expiring },
  { value: 'active', label: CONTRACT_STATUS_LABELS.active },
  { value: 'upcoming', label: CONTRACT_STATUS_LABELS.upcoming },
  { value: 'terminated', label: CONTRACT_STATUS_LABELS.terminated },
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
  const missing = missingContractFields(contract)

  if (missing.length > 0) {
    return (
      <RowAction
        hint={`Сначала заполните ${missing.join(', ')} — нажмите карандаш «Изменить»`}
      >
        <Button
          variant="outline"
          size="sm"
          aria-disabled
          className="opacity-50"
          aria-label={`Продлить нельзя: не заполнено ${missing.join(', ')}`}
          onClick={(event) => event.preventDefault()}
        >
          <CalendarPlus />
          Продлить
        </Button>
      </RowAction>
    )
  }

  return (
    <RowAction hint="Продлить срок договора">
      <ExtendContractDialog
        contract={contract}
        trigger={
          <Button variant="outline" size="sm">
            <CalendarPlus />
            Продлить
          </Button>
        }
      />
    </RowAction>
  )
}

export function ContractsTable() {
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
            placeholder="Поиск: ФИО, район, должность, ПИН, номер договора…"
            className="pl-8"
            aria-label="Поиск по контрактам"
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
              {filter.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableRowNumberHead />
              <TableHead>Сотрудник</TableHead>
              <TableHead>Район</TableHead>
              <TableHead>ПИН</TableHead>
              <TableHead>Срок</TableHead>
              <TableHead>Осталось</TableHead>
              <TableHead className="text-right">Действия</TableHead>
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
                    ? 'Ничего не найдено по заданному фильтру.'
                    : 'Контрактов пока нет. Оформите первый кнопкой сверху.'}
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
                        {contract.position ?? 'Должность не указана'}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {contract.district ?? <MissingField label="нет района" />}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {contract.pin ?? <MissingField label="нет ПИН" />}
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
                          {contract.extensions.length === 1 ? 'раз' : 'раза'}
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
                        <RowAction hint="Расторгнуть договор досрочно">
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
                      <RowAction hint="Изменить данные договора">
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
                      <RowAction hint="Удалить договор из реестра">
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
