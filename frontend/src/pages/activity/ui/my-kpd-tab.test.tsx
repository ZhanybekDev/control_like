import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { MyDay, MyDaySlot } from '@/entities/kpd'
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
  state: 'missing',
  isWeekend: false,
  ...over,
})

const dayWith = (report: string | null, mode: MyDay['mode'] = 'text'): MyDay => ({
  day: '2026-08-26',
  report,
  reportFormat: 'text',
  editedByAdmin: false,
  mode,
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
    if (String(url).includes('/kpd/me/days')) {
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
        slot({ date: '2026-08-26', state: 'missing' }),
      ],
      dayWith(REPORT),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)

    // Состояний два, а не три: «не отмечался» исчезло вместе с отметками —
    // день теперь либо описан, либо нет.
    expect(await screen.findByText('КПД сдан')).toBeInTheDocument()
    expect(screen.getByText('нет КПД')).toBeInTheDocument()
  })

  it('should_load_the_saved_report_into_the_field', async () => {
    stubApi([slot({ date: '2026-08-26' })], dayWith(REPORT))
    renderWithProviders(<MyKpdTab month="2026-08" />)

    await waitFor(() =>
      expect(screen.getByLabelText('КПД за день')).toHaveValue(REPORT),
    )
  })

  // Писать можно за любой прошедший день, поэтому пустой день открывается той
  // же формой: пустое поле — приглашение, а не отказ.
  it('should_offer_the_form_for_a_day_without_a_report', async () => {
    stubApi([slot({ date: '2026-08-25', state: 'missing' })], dayWith(null))
    renderWithProviders(<MyKpdTab month="2026-08" />)

    expect(await screen.findByLabelText('КПД за день')).toHaveValue('')
  })

  // Один путь на любой день: сегодняшний и прошлый пишутся одинаково, и решает
  // «создать или обновить» сервер.
  it('should_save_any_day_with_put', async () => {
    const seen: { method: string; url: string }[] = []
    stubApi(
      [slot({ date: '2026-08-26' })],
      dayWith('старый отчёт про вчерашний день'),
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
    expect(seen[0].url).toContain('/kpd/me/report')
  })

  it('should_keep_the_button_disabled_until_the_report_is_long_enough', async () => {
    stubApi([slot({ date: '2026-08-26' })], dayWith(null))
    renderWithProviders(<MyKpdTab month="2026-08" />)
    const user = userEvent.setup()

    const button = await screen.findByRole('button', { name: 'Сохранить' })
    expect(button).toBeDisabled()

    await user.type(screen.getByLabelText('КПД за день'), REPORT)

    expect(button).toBeEnabled()
  })

  // Судисполнитель текст не пишет: КПД сдаётся видео на Главной, а сводка дня
  // видна только для чтения — форма означала бы текст, который сервер отвергнет.
  it('should_show_a_bailiffs_day_read_only_without_the_form', async () => {
    stubApi(
      [slot({ date: '2026-08-26', state: 'reported' })],
      dayWith('Видеоотчёт о выездах: 2 из 5', 'video'),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)

    expect(await screen.findByText('Видеоотчёт о выездах: 2 из 5')).toBeInTheDocument()
    expect(screen.getByText('КПД сдаётся видеоотчётом на Главной')).toBeInTheDocument()
    expect(screen.queryByLabelText('КПД за день')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
  })

  it('should_surface_a_server_refusal_instead_of_failing_silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options?: RequestInit) => {
        if ((options?.method ?? 'GET') !== 'GET') {
          return jsonResponse({ message: 'Опишите день хотя бы в 30 символах.' }, 422)
        }
        if (String(url).includes('/kpd/me/days')) {
          return jsonResponse({ days: [slot({ date: '2026-08-26' })] })
        }
        return jsonResponse(dayWith(null))
      }),
    )
    renderWithProviders(<MyKpdTab month="2026-08" />)
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('КПД за день'), REPORT)
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    expect(
      await screen.findByText(/хотя бы в 30 символах/),
    ).toBeInTheDocument()
  })
})
