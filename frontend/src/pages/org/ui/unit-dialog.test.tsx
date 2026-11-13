import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { OrgUnit } from '@/entities/org'
import { UnitDialog } from './unit-dialog'

const UNIT: OrgUnit = {
  id: 19, name: 'Отдел кадров', kind: 'unit', positions: [], subdivisions: [], parentId: null,
  sortOrder: 0, staffQuota: 5, duties: null, ownCount: 0, holderName: null,
}

const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
  new Response(JSON.stringify(init?.method === 'PATCH' ? [UNIT] : [])),
)

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockClear()
})

describe('UnitDialog', () => {
  // В окне блока есть поле обязанностей, и оно уходит на сервер.
  it('should_save_the_duties_of_a_block', async () => {
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderWithProviders(
      <ToastProvider>
        <UnitDialog units={[UNIT]} unit={UNIT} parentId={null} open onOpenChange={() => {}} />
      </ToastProvider>,
    )

    await user.type(
      screen.getByLabelText('Функциональные обязанности'),
      'Учёт кадров',
    )
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
    )
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'PATCH')!
    expect(JSON.parse(String(init!.body))).toMatchObject({ duties: 'Учёт кадров' })
  })
})
