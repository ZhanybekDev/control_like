import type { ReactElement, ReactNode } from 'react'
import { render, screen, type RenderOptions } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { TooltipProvider } from '@/shared/ui'

export function renderWithProviders(ui: ReactElement, options?: RenderOptions) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <MemoryRouter>{children}</MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    )
  }
  return render(ui, { wrapper: Wrapper, ...options })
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
