import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MiniAppSessionContext } from '../model/session'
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

/** Сервер: день пустой (или с `report`); возвращает все запросы страницы. */
function stubApi(
  day: string,
  { mode = 'text', report = null }: { mode?: 'text' | 'video'; report?: string | null } = {},
): { method: string; url: string; body: unknown }[] {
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
        JSON.stringify({ day, report, reportFormat: 'text', editedByAdmin: false, mode }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }),
  )
  return seen
}

function Where() {
  return <p>screen {useLocation().pathname}</p>
}

const SESSION = { userId: 7, fullName: 'Осмонова Анна', language: 'ru' }

function renderDay(route: string, session = SESSION) {
  return renderWithProviders(
    <MiniAppSessionContext.Provider value={session}>
      <Routes>
        <Route path="/kpd" element={<Where />} />
        <Route path="/kpd/:day" element={<MiniAppKpdDay />} />
      </Routes>
    </MiniAppSessionContext.Provider>,
    { route },
  )
}

describe('MiniAppKpdDay', () => {
  beforeEach(() => {
    window.Telegram = { WebApp: webApp }
    vi.clearAllMocks()
    localStorage.clear()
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

  // Судисполнителю текст закрыт: вместо формы — куда идти, и сводка дня только
  // для чтения. Форма здесь кончилась бы отказом сервера.
  it('should_show_a_bailiffs_day_without_the_form', async () => {
    const seen = stubApi('2026-09-29', { mode: 'video', report: 'Видеоотчёт о выездах: 1 из 5' })
    renderDay('/kpd/today')

    expect(await screen.findByText('КПД сдаётся видеоотчётом на сайте')).toBeInTheDocument()
    expect(screen.getByText('Видеоотчёт о выездах: 1 из 5')).toBeInTheDocument()
    expect(screen.queryByLabelText('КПД за день')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
    expect(seen.every((call) => call.method === 'GET')).toBe(true)
  })

  it('should_say_a_bailiffs_past_day_has_no_videos', async () => {
    stubApi('2026-09-01', { mode: 'video' })
    renderDay('/kpd/2026-09-01')

    expect(await screen.findByText('За этот день видеоотчётов нет')).toBeInTheDocument()
    expect(screen.queryByLabelText('КПД за день')).not.toBeInTheDocument()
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

  // Набранное переживает закрытие: выгрузку WebView, истёкшую сессию, свайп
  // мимо вопроса. После сохранения черновик больше не нужен.
  it('should_keep_an_unsaved_draft_across_reopening_and_drop_it_once_saved', async () => {
    stubApi('2026-09-01')
    const first = renderDay('/kpd/2026-09-01')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    first.unmount()

    renderDay('/kpd/2026-09-01')
    await user.click(await screen.findByRole('button', { name: 'Сохранить' }))

    expect(await screen.findByRole('heading', { name: 'КПД сохранён' })).toBeInTheDocument()
    expect(localStorage.getItem('kpd:draft:7:2026-09-01')).toBeNull()
  })

  // Два аккаунта Telegram на одном телефоне: WebView общий, а черновик — нет.
  it('should_not_show_one_persons_draft_to_another', async () => {
    stubApi('2026-09-01')
    const first = renderDay('/kpd/2026-09-01')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    first.unmount()

    renderDay('/kpd/2026-09-01', { ...SESSION, userId: 8 })
    expect(await screen.findByRole('button', { name: 'Сохранить' })).toBeDisabled()
  })

  // Черновик начат с пустого дня, а потом КПД сохранили на сайте: старый
  // черновик не должен затереть сохранённое.
  it('should_drop_a_draft_started_before_a_newer_save', async () => {
    localStorage.setItem(
      'kpd:draft:7:2026-09-01',
      JSON.stringify({ base: '', doc: 'устаревший черновик из Mini App' }),
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            day: '2026-09-01',
            report: 'Сохранено с сайта позже: разобрал все заявки',
            reportFormat: 'text',
            editedByAdmin: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    )
    renderDay('/kpd/2026-09-01')

    expect(await screen.findByRole('button', { name: 'Сохранить' })).toBeDisabled()
  })

  // Черновик одного дня не всплывает в другом.
  it('should_not_carry_a_draft_over_to_another_day', async () => {
    localStorage.setItem(
      'kpd:draft:7:2026-08-31',
      JSON.stringify({ base: '', doc: 'вчерашний текст' }),
    )
    stubApi('2026-09-01')
    renderDay('/kpd/2026-09-01')

    expect(await screen.findByRole('button', { name: 'Сохранить' })).toBeDisabled()
  })

  // Мобильная связь рвётся: вместо «Failed to fetch» — что случилось, и
  // повторить можно, не закрывая приложение.
  it('should_explain_a_failed_load_and_retry_it', async () => {
    let dayLoads = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('2026-09-01')) {
          dayLoads += 1
          if (dayLoads === 1) throw new TypeError('Failed to fetch')
        }
        return new Response(
          JSON.stringify({ day: '2026-09-01', report: null, reportFormat: 'text', editedByAdmin: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )
    renderDay('/kpd/2026-09-01')
    const user = userEvent.setup()

    expect(
      await screen.findByText('Связь прервалась. Проверьте интернет и попробуйте снова.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(await screen.findByLabelText('КПД за день')).toBeInTheDocument()
  })

  it('should_send_an_unknown_day_back_to_the_list', async () => {
    stubApi('2026-09-01')
    renderDay('/kpd/yesterday')
    expect(await screen.findByText('screen /kpd')).toBeInTheDocument()
  })
})
