import type { ReactElement, ReactNode } from 'react'
import {
  render,
  screen,
  within,
  type RenderOptions,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { TooltipProvider } from '@/shared/ui'
import { MONTHS_NOMINATIVE } from './months'

// Сессия, какой её отдаёт /auth/me. Тесты собирают её через этот помощник, а не
// литералом: у сессии семь полей, и `permissions` среди них — забытое поле
// роняет любой компонент, который спрашивает право.
//
// По умолчанию — сотрудник без единого права. Нужны права — передайте их;
// нужен полный доступ — `{ isSuperuser: true }`.
export function sessionFixture(
  over: {
    id?: number
    username?: string
    role?: string
    roleName?: string
    permissions?: string[]
    isSuperuser?: boolean
    mustChangePassword?: boolean
    mustSetPin?: boolean
    missingProfile?: string[]
  } = {},
) {
  return {
    id: 1,
    username: 'u',
    role: 'user',
    roleName: 'Сотрудник',
    permissions: [],
    isSuperuser: false,
    mustChangePassword: false,
    mustSetPin: false,
    missingProfile: [],
    ...over,
  }
}

// `route` задаёт стартовый адрес роутера — без него проверка перехода «была на
// одной странице, оказалась на другой» невозможна: MemoryRouter всегда начинал
// бы с «/».
export function renderWithProviders(
  ui: ReactElement,
  options?: RenderOptions & { route?: string },
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[options?.route ?? '/']}>
            {children}
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    )
  }
  // `route` читает Wrapper; в render он не идёт — это не опция RTL.
  const renderOptions = { ...options }
  delete renderOptions.route
  return render(ui, { wrapper: Wrapper, ...renderOptions })
}

// Every answer of an object-shaped group set to null, derived from the group
// itself so a fixture cannot fall behind the type it stands for. Used to build
// «answered before this question existed» records.
export function allNull<T extends object>(group: T): T {
  return Object.fromEntries(
    Object.keys(group).map((key) => [key, null]),
  ) as T
}

// Выбор пункта в `SearchableSelect`: открыть список и нажать на вариант.
// Нативного `selectOptions` тут нет — это не `<select>`, а комбобокс с поиском.
export async function pickOption(
  user: ReturnType<typeof userEvent.setup>,
  trigger: HTMLElement,
  optionName: string | RegExp,
): Promise<void> {
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: optionName }))
}

/**
 * Выбор даты в `DatePicker`: открыть календарь и дойти до дня через год и месяц.
 *
 * Набрать дату с клавиатуры нельзя — поле только для чтения, — поэтому ни `type`,
 * ни `fireEvent.change` здесь не работают.
 */
export async function pickDate(
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  iso: string,
): Promise<void> {
  const [year, month, day] = iso.split('-').map(Number)

  await user.click(field)
  // Ищем строго внутри самого календаря. По всему документу искать нельзя: рядом
  // может быть раскрыт список с поиском — он рисуется в портале и приносит в
  // body свои кнопки, а «2026» и «Май» там ничем не отличаются от календарных.
  const calendar: Queries = within(await screen.findByRole('menu'))

  // Заголовок ищем по виду, а не по значению: в поле уже может стоять дата, и
  // тогда календарь открыт на её годе, а не на текущем.
  //
  // Сам заголовок из выбора исключаем: он остаётся на экране поверх сетки и
  // совпадает с ней по подписи — и по году («2026» и там, и там), и по месяцу
  // («Май» не сокращается до трёх букв).
  const yearHeader = headerButton(calendar, /^\d{4}$/)
  await user.click(yearHeader)
  await user.click(gridButton(calendar, String(year), yearHeader))

  const monthHeader = headerButton(
    calendar,
    new RegExp(`^(${MONTHS_NOMINATIVE.join('|')})$`),
  )
  await user.click(monthHeader)
  await user.click(
    gridButton(calendar, MONTHS_NOMINATIVE[month - 1].slice(0, 3), monthHeader),
  )

  await user.click(calendar.getByRole('button', { name: String(day) }))
}

type Queries = ReturnType<typeof within>

function gridButton(
  scope: Queries,
  name: string,
  exclude: HTMLElement,
): HTMLElement {
  const match = scope
    .getAllByRole('button', { name })
    .find((button: HTMLElement) => button !== exclude)
  if (!match) throw new Error(`Кнопка календаря не найдена: ${name}`)
  return match
}

function headerButton(
  scope: Queries,
  pattern: RegExp,
): HTMLElement {
  const match = scope
    .getAllByRole('button')
    .find((button: HTMLElement) =>
      pattern.test(button.textContent?.trim() ?? ''),
    )
  if (!match) throw new Error(`Кнопка заголовка календаря не найдена: ${pattern}`)
  return match
}

/**
 * Очистка даты в `DatePicker` с `allowEmpty`.
 *
 * После запрета ручного ввода стереть дату можно только крестиком в календаре —
 * `userEvent.clear` по полю только для чтения ничего не делает.
 */
export async function clearDate(
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
): Promise<void> {
  await user.click(field)
  await user.click(screen.getByRole('button', { name: 'Очистить дату' }))
}
