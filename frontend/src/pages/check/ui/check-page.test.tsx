import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { CheckPage } from './check-page'

describe('CheckPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should show result table after a successful check', async () => {
    const result = {
      postUrl: 'https://www.instagram.com/p/AAA/', shortcode: 'AAA', mediaId: '1',
      totalLikes: 10, likersFetched: 10, checked: 1, likedCount: 1,
      results: [{ id: 1, username: 'john', fullName: null, liked: true }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify(result), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    renderWithProviders(<CheckPage />)
    const user = userEvent.setup()

    await user.type(
      screen.getByPlaceholderText(/instagram\.com\/p/i),
      'https://www.instagram.com/p/AAA/',
    )
    await user.click(screen.getByRole('button', { name: /проверить|check/i }))

    await waitFor(() => expect(screen.getByText('@john')).toBeInTheDocument())
  })
})
