import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { KpdCard } from './kpd-card'

/**
 * Редактор подменяется простым полем — тем же приёмом, что в тестах вкладки
 * «Мой КПД». ProseMirror в jsdom не обрабатывает программный ввод: текст в DOM
 * появляется, а состояние редактора остаётся пустым, и проверялась бы не
 * карточка, а ограничение среды. Разметка и белый список узлов проверены там,
 * где они и есть предмет, — в тестах самого редактора.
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
  try {
    const parsed = JSON.parse(doc) as {
      content?: { content?: { text?: string }[] }[]
    }
    return (parsed.content ?? [])
      .map((block) => (block.content ?? []).map((leaf) => leaf.text ?? '').join(''))
      .join('\n')
  } catch {
    return doc
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const day = (report: string | null) => ({
  day: '2026-09-09',
  report,
  reportFormat: 'text' as const,
  editedByAdmin: false,
  mode: 'text' as const,
})

function stubApi(
  today: ReturnType<typeof day>,
  onWrite?: (method: string, url: string, body: unknown) => void,
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      if (method !== 'GET') {
        onWrite?.(method, String(url), JSON.parse(String(options?.body)))
        return jsonResponse(day('сохранено'))
      }
      return jsonResponse(today)
    }),
  )
}

describe('KpdCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_invite_to_write_when_the_day_is_empty', async () => {
    stubApi(day(null))
    renderWithProviders(<KpdCard />)

    expect(
      await screen.findByRole('button', { name: /Написать КПД/ }),
    ).toBeInTheDocument()
  })

  // Перечитать написанное — обычное дело, а ради этого открывать раздел незачем.
  it('should_show_the_text_already_written_today', async () => {
    stubApi(day('Разобрал заявки по контрактам'))
    renderWithProviders(<KpdCard />)

    expect(
      await screen.findByText('Разобрал заявки по контрактам'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Изменить/ })).toBeInTheDocument()
  })

  /**
   * Главное в этой карточке: писать начинают здесь же.
   *
   * Раньше кнопка вела в раздел, и до поля человек добирался переходом,
   * загрузкой списка дней и выбором сегодняшнего.
   */
  it('should_open_the_editor_in_place_instead_of_navigating', async () => {
    const user = userEvent.setup()
    stubApi(day(null))
    renderWithProviders(<KpdCard />)

    await user.click(await screen.findByRole('button', { name: /Написать КПД/ }))

    const dialog = await screen.findByRole('dialog')
    expect(await screen.findByLabelText('КПД за день')).toBeInTheDocument()
    // Адрес не менялся: карточка живёт на Главной, и уходить с неё незачем.
    expect(window.location.pathname).toBe('/')
    expect(dialog).toBeInTheDocument()
  })

  it('should_send_what_was_typed', async () => {
    const seen: { method: string; url: string }[] = []
    const user = userEvent.setup()
    stubApi(day(null), (method, url) => seen.push({ method, url }))
    renderWithProviders(<KpdCard />)

    await user.click(await screen.findByRole('button', { name: /Написать КПД/ }))
    await user.type(
      await screen.findByLabelText('КПД за день'),
      'Разобрал заявки по контрактам и созвонился с районом',
    )
    // Кнопка гаснет, пока текст короче минимума: ждём, что редактор принял
    // ввод, — иначе клик пришёлся бы по отключённой кнопке.
    const saveButton = screen.getByRole('button', { name: 'Сохранить' })
    await waitFor(() => expect(saveButton).toBeEnabled())
    await user.click(saveButton)

    await waitFor(() => expect(seen).toHaveLength(1))
    expect(seen[0].method).toBe('PUT')
    expect(seen[0].url).toContain('/kpd/me/report')
  })

  // «Ок» вместо КПД обесценивает всю затею, и кнопка гаснет до запроса.
  it('should_keep_saving_disabled_until_the_report_is_long_enough', async () => {
    const user = userEvent.setup()
    stubApi(day(null))
    renderWithProviders(<KpdCard />)

    await user.click(await screen.findByRole('button', { name: /Написать КПД/ }))
    await screen.findByLabelText('КПД за день')

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  })

  it('should_surface_a_failure_instead_of_an_empty_card', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ message: 'Сервер не ответил' }, 500)),
    )
    renderWithProviders(<KpdCard />)

    expect(await screen.findByText(/Сервер не ответил/)).toBeInTheDocument()
  })
})
