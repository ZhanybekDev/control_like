import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { OrgUnit } from '@/entities/org'
import { AddToUnitDialog } from './add-to-unit-dialog'

const UNIT: OrgUnit = {
  id: 7,
  name: 'Отдел кадров',
  kind: 'unit',
  positions: [],
  subdivisions: [],
  parentId: 1,
  sortOrder: 0,
  staffQuota: null,
  duties: null,
  ownCount: 0,
  holderName: null,
}
const OPTIONS = [
  { id: 1, category: 'position', value: 'Башкы адис' },
  { id: 2, category: 'position', value: 'Сот аткаруучу' },
  { id: 3, category: 'subdivision', value: 'Ош шаардык САКБ' },
]
const person = (accountId: number, fullName: string, position: string, pssiName: string) => ({
  accountId, fullName, position, pssiName, hasAvatar: false, updatedAt: '2026-11-11T00:00:00Z', unitIds: [], unitNames: [],
})
const CANDIDATES = [
  person(11, 'Асанова Айгуль', 'Башкы адис', 'Центральный аппарат'),
  person(12, 'Бакиев Бакыт', 'Башкы адис', 'Ош областындагы САКБнын бөлүмү'),
  person(13, 'Осмонов Осмон', 'Сот аткаруучу', 'Ош шаардык САКБ'),
  person(14, 'Ошская Олжобай', 'Иш-кагаздарын жүргүзүүчүсү', 'Ош шаардык САКБ'),
]

const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'PATCH') return new Response(JSON.stringify([UNIT]))
  if (init?.method === 'POST') return new Response(null, { status: 204 })
  if (path.includes('/org/candidates')) return new Response(JSON.stringify(CANDIDATES))
  return new Response(JSON.stringify(OPTIONS))
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockClear()
})

function renderDialog() {
  vi.stubGlobal('fetch', fetchMock)
  return renderWithProviders(
    <ToastProvider>
      <AddToUnitDialog unit={UNIT} open onOpenChange={() => {}} canCompose canPick />
    </ToastProvider>,
  )
}

const sent = (method: string) => {
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === method)
  return call ? { url: String(call[0]), body: JSON.parse(String(call[1]!.body)) as unknown } : null
}

describe('AddToUnitDialog', () => {
  // «Все с этой должностью» — должность уходит в состав блока.
  it('should_add_a_whole_position', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByLabelText('Выберите должность'))
    await user.click(await screen.findByRole('option', { name: /Башкы адис/ }))
    expect(screen.getByRole('radio', { name: /Всех с этой должностью · 2/ })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Добавить' }))

    await waitFor(() => expect(sent('PATCH')).not.toBeNull())
    expect(sent('PATCH')).toEqual({
      url: expect.stringContaining('/org/units/7'),
      body: { positions: ['Башкы адис'] },
    })
  })

  // «Кого-то конкретного» из должности — поимённо.
  it('should_add_chosen_people_of_a_position', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByLabelText('Выберите должность'))
    await user.click(await screen.findByRole('option', { name: /Башкы адис/ }))
    await user.click(screen.getByRole('radio', { name: 'Выбрать людей' }))
    const list = screen.getByRole('group', { name: 'Люди' })
    expect(within(list).getAllByRole('checkbox')).toHaveLength(2)
    await user.click(within(list).getByRole('checkbox', { name: /Асанова Айгуль/ }))
    await user.click(screen.getByRole('button', { name: 'Добавить' }))

    await waitFor(() => expect(sent('POST')).not.toBeNull())
    expect(sent('POST')).toEqual({
      url: expect.stringContaining('/org/units/7/members'),
      body: { accountIds: [11] },
    })
  })

  // Подразделение целиком.
  it('should_add_a_whole_subdivision', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('radio', { name: 'Подразделение' }))
    await user.click(screen.getByLabelText('Выберите подразделение'))
    await user.click(await screen.findByRole('option', { name: /Ош шаардык САКБ/ }))
    expect(screen.getByRole('radio', { name: /Всё подразделение · 2/ })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Добавить' }))

    await waitFor(() => expect(sent('PATCH')).not.toBeNull())
    expect(sent('PATCH')!.body).toEqual({ subdivisions: ['Ош шаардык САКБ'] })
  })

  // «Сотрудник» — список всех виден сразу, без ввода: выбирают из списка.
  it('should_list_everyone_before_typing_in_person_mode', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('radio', { name: 'Сотрудник' }))
    const list = screen.getByRole('group', { name: 'Люди' })
    await waitFor(() => expect(within(list).getAllByRole('checkbox')).toHaveLength(4))
    await user.click(within(list).getByRole('checkbox', { name: /Бакиев Бакыт/ }))
    await user.click(screen.getByRole('button', { name: 'Добавить' }))

    await waitFor(() => expect(sent('POST')).not.toBeNull())
    expect(sent('POST')!.body).toEqual({ accountIds: [12] })
  })

  // Просто конкретный сотрудник — из всех, с поиском.
  it('should_add_a_specific_person_found_by_name', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('radio', { name: 'Сотрудник' }))
    await user.type(screen.getByLabelText('Поиск сотрудника'), 'Осмонов')
    const list = screen.getByRole('group', { name: 'Люди' })
    expect(within(list).getAllByRole('checkbox')).toHaveLength(1)
    await user.click(within(list).getByRole('checkbox', { name: /Осмонов Осмон/ }))
    await user.click(screen.getByRole('button', { name: 'Добавить' }))

    await waitFor(() => expect(sent('POST')).not.toBeNull())
    expect(sent('POST')!.body).toEqual({ accountIds: [13] })
  })
})
