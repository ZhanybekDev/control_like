import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { NotificationMessagePage } from './notification-message-page'

const full = 'Начало '.repeat(100) + 'Важное окончание полной рассылки'
afterEach(() => vi.unstubAllGlobals())
describe('Личный полный текст Push', () => {
  it('обычный получатель читает окончание длинного сообщения без mailings.view', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url) =>
          new Response(
            JSON.stringify(
              String(url).endsWith('/auth/me')
                ? sessionFixture()
                : { id: 7, title: 'Рассылка', body: full, link: '/posts/5' },
            ),
          ),
      ),
    )
    renderWithProviders(
      <Routes>
        <Route path="/messages/:id" element={<NotificationMessagePage />} />
      </Routes>,
      { route: '/messages/7' },
    )
    expect(await screen.findByText(full)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Открыть событие' })).toHaveAttribute(
      'href',
      '/posts/5',
    )
  })
  it('не показывает чужой полный текст при 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) =>
        String(url).endsWith('/auth/me')
          ? new Response(JSON.stringify(sessionFixture({ id: 2 })))
          : new Response(JSON.stringify({ message: 'Сообщение не найдено' }), { status: 404 }),
      ),
    )
    renderWithProviders(
      <Routes>
        <Route path="/messages/:id" element={<NotificationMessagePage />} />
      </Routes>,
      { route: '/messages/7' },
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Сообщение недоступно')
    expect(screen.queryByText(full)).not.toBeInTheDocument()
  })
})
