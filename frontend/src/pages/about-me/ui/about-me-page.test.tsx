import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { AboutMePage } from './about-me-page'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const admin = {
  id: 1,
  username: 'admin',
  role: 'admin',
  createdAt: '2026-06-04T10:00:00.000Z',
}
const ivan = {
  id: 2,
  username: 'ivan',
  role: 'user',
  createdAt: '2026-07-01T10:00:00.000Z',
}

describe('AboutMePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should show the profile and, for an admin, the users section', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/users/me')) return jsonResponse(admin)
        if (url.endsWith('/users')) return jsonResponse([admin, ivan])
        return jsonResponse({}, 404)
      }),
    )

    renderWithProviders(<AboutMePage />)

    expect(
      await screen.findByRole('heading', { name: 'Обо мне' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('В системе с')).toBeInTheDocument()
    expect(screen.getByText('admin', { selector: 'h2' })).toBeInTheDocument()
    // Admin-only management section, listing other users with a role control.
    expect(
      await screen.findByRole('heading', { name: 'Пользователи' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('ivan')).toBeInTheDocument()
    expect(
      screen.getByRole('combobox', { name: /Роль пользователя ivan/i }),
    ).toBeInTheDocument()
  })
})
