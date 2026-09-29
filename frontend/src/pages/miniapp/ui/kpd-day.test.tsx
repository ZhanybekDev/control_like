import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MiniAppKpdDay } from './kpd-day'

// Редактор подменён простым полем: здесь проверяется экран — какой день он
// открыл, куда сохраняет, что просит у Telegram. Набор в ProseMirror — чужое
// поведение, и в jsdom ему не хватает DOM-API.
vi.mock('@/shared/ui/rich-text-editor', () => ({
  RichTextEditor: ({
    onChange,
    ariaLabel,
  }: {
    onChange: (doc: string) => void
    ariaLabel: string
  }) => (
    <textarea
      aria-label={ariaLabel}
      onChange={(event) =>
        onChange(
          JSON.stringify({
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: event.target.value }] },
            ],
          }),
        )
      }
    />
  ),
}))

const REPORT = 'Разобрал заявки по контрактам и созвонился с ПССИ Ош'

const webApp = {
  initData: 'signed',
  ready: vi.fn(),
  expand: vi.fn(),
  close: vi.fn(),
  enableClosingConfirmation: vi.fn(),
  disableClosingConfirmation: vi.fn(),
  HapticFeedback: { notificationOccurred: vi.fn() },
}

/** Сервер: день пустой; возвращает все запросы страницы. */
function stubApi(day: string): { method: string; url: string; body: unknown }[] {
  const seen: { method: string; url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      seen.push({
        method,
        url: String(url),
        body: options?.body ? JSON.parse(String(options.body)) : null,
      })
      return new Response(
        JSON.stringify({ day, report: null, reportFormat: 'text', editedByAdmin: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }),
  )
  return seen
}

function Where() {
  return <p>screen {useLocation().pathname}</p>
}

function renderDay(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/kpd" element={<Where />} />
      <Route path="/kpd/:day" element={<MiniAppKpdDay />} />
    </Routes>,
    { route },
  )
}

describe('MiniAppKpdDay', () => {
  beforeEach(() => {
    window.Telegram = { WebApp: webApp }
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete window.Telegram
  })

  // Кнопка «Написать КПД» в боте открывает сегодняшний день — какой он,
  // решает сервер, а не часы телефона.
  it('should_open_today_as_the_server_counts_it', async () => {
    const seen = stubApi('2026-09-29')
    renderDay('/kpd/today')

    expect(await screen.findByText('Мой КПД за сегодня')).toBeInTheDocument()
    expect(screen.getByText('29.09.2026')).toBeInTheDocument()
    expect(seen[0].url).toMatch(/\/kpd\/me$/)
  })

  // Прошедший день листают из истории: подтверждение на весь экран, и путь
  // обратно к списку, а не закрытие приложения.
  it('should_save_a_past_day_confirm_it_and_lead_back_to_the_list', async () => {
    const seen = stubApi('2026-09-01')
    renderDay('/kpd/2026-09-01')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(await screen.findByRole('heading', { name: 'КПД сохранён' })).toBeInTheDocument()
    expect(screen.getByText('за 01.09.2026')).toBeInTheDocument()
    const put = seen.find((call) => call.method === 'PUT')
    expect(put?.url).toContain('/kpd/me/report')
    expect(put?.body).toMatchObject({ day: '2026-09-01' })
    expect(webApp.HapticFeedback.notificationOccurred).toHaveBeenCalledWith('success')
    expect(webApp.close).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'К списку дней' }))
    expect(await screen.findByText('screen /kpd')).toBeInTheDocument()
  })

  // Выбор владельца (23.09): сегодняшний КПД — подтверждение на весь экран, и
  // приложение закрывается само.
  it('should_confirm_todays_report_and_close_the_app', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      stubApi('2026-09-29')
      renderDay('/kpd/today')
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

      await user.type(await screen.findByLabelText('КПД за день'), REPORT)
      await user.click(screen.getByRole('button', { name: 'Сохранить' }))

      expect(await screen.findByRole('heading', { name: 'КПД сохранён' })).toBeInTheDocument()
      expect(screen.getByText(/^сегодня в \d{2}:\d{2}$/)).toBeInTheDocument()
      expect(screen.getByText('Закрываю приложение…')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(1500)
      expect(webApp.close).toHaveBeenCalled()

      // Клиент закрытие проигнорировал — экран перестаёт его обещать.
      await vi.advanceTimersByTimeAsync(1500)
      expect(await screen.findByRole('button', { name: 'Дополнить КПД' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  // Обрыв связи — не технический текст `fetch`, а что делать.
  it('should_explain_a_lost_connection_in_plain_words', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if ((options?.method ?? 'GET') !== 'GET') throw new TypeError('Failed to fetch')
        return new Response(
          JSON.stringify({ day: '2026-09-01', report: null, reportFormat: 'text', editedByAdmin: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )
    renderDay('/kpd/2026-09-01')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(
      await screen.findByText('Связь прервалась. Проверьте интернет и попробуйте снова.'),
    ).toBeInTheDocument()
  })

  // Набранный абзац теряется от одного свайпа — пока он не сохранён, Telegram
  // спрашивает перед закрытием.
  it('should_ask_before_closing_while_the_text_is_unsaved', async () => {
    stubApi('2026-09-01')
    const view = renderDay('/kpd/2026-09-01')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), 'Начал')
    expect(webApp.enableClosingConfirmation).toHaveBeenCalled()

    view.unmount()
    expect(webApp.disableClosingConfirmation).toHaveBeenCalled()
  })

  it('should_send_an_unknown_day_back_to_the_list', async () => {
    stubApi('2026-09-01')
    renderDay('/kpd/yesterday')
    expect(await screen.findByText('screen /kpd')).toBeInTheDocument()
  })
})
