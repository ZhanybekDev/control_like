import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { MyDay, MyDaySlot } from '../api/my-kpd-api'
import { MyKpdTab } from './my-kpd-tab'

/**
 * Редактор подменён простым полем.
 *
 * Здесь проверяется проводка вкладки — какой маршрут дёргается, когда гаснет
 * кнопка, что показывается вместо поля. Набор текста в ProseMirror это
 * поведение чужой библиотеки, и в jsdom он требует DOM-API, которых там нет.
 * Что редактор умеет и чего не умеет, проверяет `rich-text-editor.test.ts` по
 * схеме — там это и есть предмет.
 */
vi.mock('@/shared/ui/rich-text-editor', () => ({
  RichTextEditor: ({
    value,
    onChange,
    ariaLabel,
  }: {
    value: string
    onChange: (doc: string) => void
    ariaLabel: string
  }) => (
    <textarea
      aria-label={ariaLabel}
      value={docToText(value)}
      onChange={(event) => onChange(textToDoc(event.target.value))}
    />
  ),
}))

function textToDoc(text: string): string {
  return JSON.stringify({
    type: 'doc',
    content: [
      { type: 'paragraph', content: text === '' ? [] : [{ type: 'text', text }] },
    ],
  })
}

function docToText(doc: string): string {
  if (doc === '') return ''
  const parts: string[] = []
  const walk = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return
    const record = node as { text?: unknown; content?: unknown }
    if (typeof record.text === 'string') parts.push(record.text)
    if (Array.isArray(record.content)) record.content.forEach(walk)
  }
  walk(JSON.parse(doc))
  return parts.join('')
}

const slot = (over: Partial<MyDaySlot>): MyDaySlot => ({
  date: '2026-08-27',
  state: 'no_report',
  isWeekend: false,
  ...over,
})

const closedDay = (report: string | null): MyDay => ({
  day: '2026-08-26',
  shift: {
    checkinTime: '09:02',
    checkoutTime: '18:14',
    duration: '8 ч 12 мин',
    isOpen: false,
    flags: [],
    flagsTitle: '',
    report,
    reportFormat: 'text',
  },
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi(
  days: MyDaySlot[],
  day: MyDay,
  onWrite?: (method: string, url: string, body: unknown) => void,
): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET'
    if (method !== 'GET') {
      onWrite?.(method, String(url), JSON.parse(String(options?.body)))
      return jsonResponse(day)
    }
    if (String(url).includes('/attendance/me/days')) {
      return jsonResponse({ days })
    }
    return jsonResponse(day)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const REPORT = 'Разобрал заявки по контрактам и созвонился с ПССИ Ош'

describe('MyKpdTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_show_my_own_days_with_their_state', async () => {
    stubApi(
      [
        slot({ date: '2026-08-27', state: 'reported' }),
        slot({ date: '2026-08-26', state: 'no_report' }),
        slot({ date: '2026-08-25', state: 'absent' }),
      ],
      closedDay(REPORT),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)

    expect(await screen.findByText('КПД сдан')).toBeInTheDocument()
    expect(screen.getByText('нет КПД')).toBeInTheDocument()
    expect(screen.getByText('не отмечался')).toBeInTheDocument()
  })

  it('should_load_the_saved_report_into_the_field', async () => {
    stubApi([slot({ date: '2026-08-26' })], closedDay(REPORT))
    renderWithProviders(<MyKpdTab month="2026-08" />)

    await waitFor(() =>
      expect(screen.getByLabelText('КПД за день')).toHaveValue(REPORT),
    )
  })

  // День без отметки — обычное состояние, а не ошибка. Пустое поле здесь
  // означало бы «пиши», хотя писать некуда: КПД привязан к смене.
  it('should_explain_why_a_day_without_a_shift_has_nothing_to_write', async () => {
    stubApi([slot({ date: '2026-08-25', state: 'absent' })], {
      day: '2026-08-25',
      shift: null,
    })
    renderWithProviders(<MyKpdTab month="2026-08" />)

    expect(await screen.findByText(/КПД привязан к смене/)).toBeInTheDocument()
    expect(screen.queryByLabelText('КПД за день')).not.toBeInTheDocument()
  })

  // Закрытый день правится через PUT: закрывать нечего, меняется только текст.
  it('should_save_an_edit_of_a_finished_day_with_put', async () => {
    const seen: { method: string; url: string }[] = []
    stubApi(
      [slot({ date: '2026-08-26' })],
      closedDay('старый отчёт про вчерашний день'),
      (method, url) => seen.push({ method, url }),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)
    const user = userEvent.setup()

    const field = await screen.findByLabelText('КПД за день')
    await user.clear(field)
    await user.type(field, REPORT)
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(seen).toHaveLength(1))
    expect(seen[0].method).toBe('PUT')
    expect(seen[0].url).toContain('/attendance/me/report')
  })

  /**
   * Открытую смену закрывает checkout — он проставляет реальное время ухода.
   * Записать текст через PUT здесь нельзя: день остался бы открытым до ночного
   * автозакрытия, и часы посчитались бы не по уходу человека.
   */
  it('should_finish_an_open_day_through_checkout_not_through_the_report_route', async () => {
    const seen: { method: string; url: string }[] = []
    stubApi(
      [slot({ date: '2026-08-27' })],
      {
        day: '2026-08-27',
        shift: {
          checkinTime: '09:02',
          checkoutTime: null,
          duration: '3 ч',
          isOpen: true,
          flags: [],
          flagsTitle: '',
          report: null,
          reportFormat: 'text',
        },
      },
      (method, url) => seen.push({ method, url }),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    await user.click(screen.getByRole('button', { name: 'Завершить день' }))

    await waitFor(() => expect(seen).toHaveLength(1))
    expect(seen[0].method).toBe('POST')
    expect(seen[0].url).toContain('/attendance/me/checkout')
  })

  it('should_keep_the_button_disabled_until_the_report_is_long_enough', async () => {
    stubApi([slot({ date: '2026-08-26' })], closedDay(null))
    renderWithProviders(<MyKpdTab month="2026-08" />)
    const user = userEvent.setup()

    const button = await screen.findByRole('button', { name: 'Сохранить' })
    expect(button).toBeDisabled()

    await user.type(screen.getByLabelText('КПД за день'), REPORT)

    expect(button).toBeEnabled()
  })

  it('should_surface_a_server_refusal_instead_of_failing_silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) => {
        if ((options?.method ?? 'GET') !== 'GET') {
          return jsonResponse({ message: 'День ещё не завершён' }, 409)
        }
        if (String(url).includes('/attendance/me/days')) {
          return jsonResponse({ days: [slot({ date: '2026-08-26' })] })
        }
        return jsonResponse(closedDay(null))
      }),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(
      await screen.findByText(/День ещё не завершён/),
    ).toBeInTheDocument()
  })
})
