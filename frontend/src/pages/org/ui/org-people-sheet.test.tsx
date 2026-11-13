import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import { OrgPeopleSheet } from './org-people-sheet'

const unit = (duties: string | null) => ({
  id: 19, name: 'Отдел кадров', kind: 'unit', positions: [], subdivisions: [], parentId: 13,
  sortOrder: 1, staffQuota: 5, duties, ownCount: 1, holderName: null,
})
const PEOPLE = [
  { accountId: 8, fullName: 'Кубатбеков Мелисбек', position: 'Персоналды башкаруу бөлүмүнүн башчысы', pssiName: 'Центральный аппарат', hasAvatar: false, updatedAt: '2026-11-11T00:00:00Z', byPosition: true, bySubdivision: false, pinned: false },
]

let duties: string | null = 'Учёт кадров\nПовышение квалификации'
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'PATCH') {
    duties = (JSON.parse(String(init.body)) as { duties: string | null }).duties
    return new Response(JSON.stringify([unit(duties)]))
  }
  if (path.includes('/people')) return new Response(JSON.stringify(PEOPLE))
  return new Response(JSON.stringify([unit(duties)]))
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  duties = 'Учёт кадров\nПовышение квалификации'
})

function renderSheet(canCompose: boolean) {
  vi.stubGlobal('fetch', fetchMock)
  return renderWithProviders(
    <ToastProvider>
      <OrgPeopleSheet
        view={{ mode: 'target', target: { kind: 'unit', id: 19 }, title: 'Отдел кадров', editable: true }}
        canAssign={false}
        canCompose={canCompose}
        onClose={() => {}}
      />
    </ToastProvider>,
  )
}

describe('OrgPeopleSheet', () => {
  // Нажали на блок — сверху его функциональные обязанности, ниже люди.
  it('should_show_the_duties_of_the_block_above_its_people', async () => {
    renderSheet(false)

    const section = await screen.findByRole('region', { name: 'Функциональные обязанности' })
    expect(section).toHaveTextContent('Учёт кадров')
    expect(section).toHaveTextContent('Повышение квалификации')
    expect(await screen.findByText('Кубатбеков Мелисбек')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Изменить обязанности' })).not.toBeInTheDocument()
  })

  // Блок открывается модальным окном по центру, а не выезжающей панелью.
  it('should_open_the_block_as_a_centered_modal', async () => {
    renderSheet(false)

    const modal = await screen.findByRole('dialog', { name: 'Отдел кадров' })
    expect(modal).toHaveAttribute('data-slot', 'dialog-content')
  })

  // Обязанности правят прямо в панели блока.
  it('should_edit_the_duties_in_place', async () => {
    const user = userEvent.setup()
    renderSheet(true)

    await user.click(await screen.findByRole('button', { name: 'Изменить обязанности' }))
    const field = screen.getByRole('textbox', { name: 'Функциональные обязанности' })
    await user.clear(field)
    await user.type(field, 'Кадровое делопроизводство')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(duties).toBe('Кадровое делопроизводство'))
    expect(
      await screen.findByRole('region', { name: 'Функциональные обязанности' }),
    ).toHaveTextContent('Кадровое делопроизводство')
  })
})
