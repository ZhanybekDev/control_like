import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { PostReminderPage } from './post-reminder-page'

afterEach(() => vi.unstubAllGlobals())
describe('Переход из напоминания о лайке или комментарии', () => {
  it.each(['лайк', 'комментарий'])('обычный user открывает нужный пост: %s', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url) =>
          new Response(
            JSON.stringify(
              String(url).endsWith('/auth/me')
                ? sessionFixture()
                : {
                    id: 5,
                    caption: 'Нужный пост компании',
                    postUrl: 'https://www.instagram.com/p/ABC/',
                    hasThumbnail: false,
                  },
            ),
          ),
      ),
    )
    renderWithProviders(
      <Routes>
        <Route path="/posts/:id" element={<PostReminderPage />} />
      </Routes>,
      { route: '/posts/5' },
    )
    expect(await screen.findByText('Нужный пост компании')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Открыть пост в Instagram' })).toHaveAttribute(
      'href',
      'https://www.instagram.com/p/ABC/',
    )
    expect(screen.queryByRole('button', { name: /обновить|напомнить/i })).not.toBeInTheDocument()
  })
})
