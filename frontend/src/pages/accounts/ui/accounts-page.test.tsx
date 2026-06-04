import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { AccountsPage } from './accounts-page'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('AccountsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should show empty state when no accounts', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([])))
    renderWithProviders(<AccountsPage />)
    expect(await screen.findByText(/пока нет ни одного аккаунта|no accounts yet/i)).toBeInTheDocument()
  })

  it('should create an account and clear the form', async () => {
    const created = {
      id: 1, username: 'john', fullName: null, isActive: true,
      createdAt: '', updatedAt: '',
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([]))        // initial list
      .mockResolvedValueOnce(jsonResponse(created))   // POST create
      .mockResolvedValue(jsonResponse([created]))     // refetch list
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<AccountsPage />)
    const user = userEvent.setup()

    const usernameInput = await screen.findByLabelText(/username/i)
    await user.type(usernameInput, 'john')
    await user.click(screen.getByRole('button', { name: /добавить|add/i }))

    await waitFor(() => expect(screen.getByText('@john')).toBeInTheDocument())
    expect((usernameInput as HTMLInputElement).value).toBe('')
  })
})
