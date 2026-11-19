import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { i18next } from '@/shared/i18n'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { MandatoryNoticeGate } from './mandatory-notice-gate'

const session = vi.hoisted(() => ({ mustChangePassword: false }))
// Word собирается и сохраняется в браузере — в jsdom только факт вызова.
const docx = vi.hoisted(() => ({
  buildRosterDocx: vi.fn(async () => new Blob(['docx'])),
  saveBlob: vi.fn(),
}))
vi.mock('../lib/roster-docx', () => docx)
vi.mock('@/entities/session', () => ({
  useCurrentUser: () => ({
    data: { id: 1, username: 'u', mustChangePassword: session.mustChangePassword },
  }),
}))

const PLAIN = { titleKy: null, bodyKy: null, pssiRoster: false, pssiName: null, roster: null }
const PENDING = [
  { ...PLAIN, id: 7, kind: 'regular', title: 'Прочитать приказ', body: 'До пятницы', linkUrl: 'https://example.com/order', createdAt: '2026-11-11T00:00:00Z', startsAt: null, endsAt: null },
  { ...PLAIN, id: 8, kind: 'regular', title: 'Сдать отчёт', body: 'Через форму', linkUrl: null, createdAt: '2026-11-11T01:00:00Z', startsAt: null, endsAt: null },
]
const ROSTER = {
  id: 10,
  kind: 'regular',
  title: 'Проверьте список сотрудников',
  body: 'Расхождения: Word на WhatsApp +996 551 356 350.',
  titleKy: 'Кызматкерлердин тизмесин текшериңиз',
  bodyKy: 'Дал келбесе, Word WhatsAppка',
  linkUrl: 'https://wa.me/996551356350',
  createdAt: '2026-11-11T03:00:00Z',
  startsAt: null,
  endsAt: null,
  pssiRoster: true,
  pssiName: 'Ош шаардык САКБ',
  roster: [
    {
      accountId: 3,
      fullName: 'Гостев Гоша',
      position: 'Сот аткаруучу',
      phone: '+996700000003',
      secondment: { direction: 'in', pssiName: 'Сокулук районунун САКБ', from: '2026-10-01', until: '2026-12-31' },
    },
    { accountId: 1, fullName: 'Асанова Айгуль', position: 'Сот аткаруучу', phone: '+996700000001', secondment: null },
    { accountId: 2, fullName: 'Улуков Улан', position: 'Улук сот аткаруучу', phone: '+996700000002', secondment: null },
  ],
}
const ZOOM = {
  ...PLAIN,
  id: 9,
  kind: 'zoom',
  title: 'Планёрка',
  body: '',
  linkUrl: 'https://us06web.zoom.us/j/85012345678',
  createdAt: '2026-11-11T02:00:00Z',
  startsAt: '2026-11-12T04:00:00Z',
  endsAt: '2026-11-12T05:00:00Z',
}

// Должности хранятся по-кыргызски, на русском сайте показывается перевод.
const CONFIG_OPTIONS = [
  { id: 1, category: 'position', value: 'Сот аткаруучу', labelRu: 'Судебный исполнитель', labelKy: null },
]

let pending: Record<string, unknown>[] = [...PENDING]
let rosterChangesStatus = 204
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'POST' && path.includes('/roster-changes')) {
    return rosterChangesStatus === 204
      ? new Response(null, { status: 204 })
      : new Response(JSON.stringify({ message: 'Хранилище недоступно' }), {
          status: rosterChangesStatus,
        })
  }
  if (path.includes('/config-options')) return new Response(JSON.stringify(CONFIG_OPTIONS))
  if (path.includes('/subdivision-regions')) return new Response(JSON.stringify([]))
  if (init?.method === 'POST' && path.includes('/ack')) {
    const id = Number(path.match(/notices\/(\d+)\/ack/)![1])
    pending = pending.filter((notice) => notice.id !== id)
    return new Response(null, { status: 204 })
  }
  return new Response(JSON.stringify(pending))
})

afterEach(async () => {
  await i18next.changeLanguage('ru')
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  pending = [...PENDING]
  session.mustChangePassword = false
  rosterChangesStatus = 204
  docx.buildRosterDocx.mockClear()
  docx.saveBlob.mockClear()
})

const posted = (fragment: string): unknown[] =>
  fetchMock.mock.calls
    .filter(([url, init]) => init?.method === 'POST' && String(url).includes(fragment))
    .map(([, init]) => JSON.parse(String(init?.body)))

describe('MandatoryNoticeGate', () => {
  // Окно не закрыть ничем, кроме «Сделал»; после него — следующее.
  it('should_show_notices_one_by_one_until_each_is_done', async () => {
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    const dialog = await screen.findByRole('dialog', { name: /Прочитать приказ/ })
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Открыть ссылку/ })).toHaveAttribute(
      'href',
      'https://example.com/order',
    )
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: /Прочитать приказ/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Сделал' }))
    expect(await screen.findByRole('dialog', { name: /Сдать отчёт/ })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/notices/7/ack'),
      expect.objectContaining({ method: 'POST' }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Сделал' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('should_wait_for_the_forced_password_change', async () => {
    session.mustChangePassword = true
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // Zoom-встреча: вместо «Сделал» — личная ссылка через сайт.
  it('should_send_into_zoom_through_the_personal_link', async () => {
    pending = [ZOOM]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    const link = await screen.findByRole('link', { name: /Войти в Zoom/ })
    expect(link.getAttribute('href')).toMatch(/\/notices\/9\/zoom$/)
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.queryByRole('button', { name: 'Сделал' })).not.toBeInTheDocument()
    expect(screen.getByText(/начнётся в/)).toBeInTheDocument()

    fireEvent.click(link)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  // Приглашение в группу WhatsApp: одна кнопка — открыть группу; переход и
  // есть отметка, «Сделал» не нужен.
  it('should_join_the_whatsapp_group_with_one_button', async () => {
    pending = [
      {
        ...PENDING[0],
        title: 'Вступите в группу',
        body: 'Все судебные исполнители должны быть в группе.',
        linkUrl: 'https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE',
      },
    ]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    const link = await screen.findByRole('link', { name: /Перейти в группу WhatsApp/ })
    expect(link).toHaveAttribute('href', 'https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.queryByRole('button', { name: 'Сделал' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Открыть ссылку/ })).not.toBeInTheDocument()

    fireEvent.click(link)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/notices/7/ack'),
      expect.objectContaining({ method: 'POST' }),
    )
  })

  // Слова в [скобках] — ссылка уведомления прямо в тексте, без кнопки.
  it('should_turn_bracketed_words_into_the_notice_link', async () => {
    pending = [
      {
        ...PENDING[0],
        body: 'Вступите в группу [Судебные исполнители при ГП КР] до пятницы.',
        linkUrl: 'https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE',
      },
    ]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    const link = await screen.findByRole('link', { name: /Судебные исполнители при ГП КР/ })
    expect(link).toHaveAttribute('href', 'https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE')
    expect(screen.getByText(/Вступите в группу/)).not.toHaveTextContent('[')
    expect(screen.queryByRole('link', { name: /Открыть ссылку/ })).not.toBeInTheDocument()
  })

  // Сверка без правок: одна «Готово» — подтвердить, что список верный.
  it('should_confirm_an_unchanged_roster', async () => {
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(
      <MandatoryNoticeGate languageSwitcher={<button type="button">RU</button>} />,
    )
    const user = userEvent.setup()

    const dialog = await screen.findByRole('dialog', { name: /Проверьте список сотрудников/ })
    expect(within(dialog).getByRole('button', { name: 'RU' })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Сотрудники ПССИ' })
    expect(list).toHaveTextContent('Асанова Айгуль')
    expect(list).toHaveTextContent('+996700000002')
    await waitFor(() => expect(list).toHaveTextContent('Судебный исполнитель'))
    expect(screen.getByText('Ош шаардык САКБ · 3')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Гостев Гоша: прикомандирован из Сокулук районунун САКБ' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Написать в WhatsApp +996 551 356 350' }),
    ).toHaveAttribute('href', 'https://wa.me/996551356350')
    expect(screen.queryByRole('button', { name: /Скачать/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Готово' }))
    await user.click(await screen.findByRole('button', { name: 'Отмена' }))
    expect(posted('/ack')).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Готово' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Список верный или вы уже отправили свой исправленный список в WhatsApp.',
    )
    await user.click(screen.getByRole('button', { name: 'Подтверждаю' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(posted('/notices/10/ack')).toEqual([{ answer: 'confirmed' }])
    expect(docx.saveBlob).not.toHaveBeenCalled()
  })

  // Сверка с правками: «Готово» скачивает Word, шлёт правки и отвечает «расхождения».
  it('should_export_and_send_the_changes', async () => {
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Сотрудники ПССИ' })

    await user.click(screen.getByRole('button', { name: 'Вычеркнуть: Асанова Айгуль' }))
    expect(screen.getByText('Асанова Айгуль')).toHaveClass('line-through')
    expect(screen.getByText('Ош шаардык САКБ · 2')).toBeInTheDocument()
    expect(screen.getByText(/скачается файл Word/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Вернуть в список: Асанова Айгуль' }))
    expect(screen.queryByText(/скачается файл Word/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Вычеркнуть: Асанова Айгуль' }))

    await user.click(screen.getByRole('button', { name: 'Готово' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(docx.saveBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.docx$/))
    expect(posted('/notices/10/roster-changes')).toEqual([
      { removed: [1], seconded: [], added: [] },
    ])
    expect(posted('/notices/10/ack')).toEqual([{ answer: 'mismatch' }])
  })

  it('should_check_added_people_before_sending', async () => {
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Сотрудники ПССИ' })

    // Пустая строка после «+» — не правка и не ошибка.
    await user.click(screen.getByRole('button', { name: 'Добавить сотрудника' }))
    const name = screen.getByRole('textbox', { name: 'ФИО нового сотрудника' })
    expect(name).toHaveFocus()
    expect(screen.queryByText(/скачается файл Word/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Заполните ФИО/)).not.toBeInTheDocument()

    await user.type(name, 'улуков  улан')
    expect(screen.getByText('Уже есть в списке: Улуков Улан')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Готово' })).toBeDisabled()

    await user.clear(name)
    await user.type(name, 'Новиков Нурбек')
    await user.click(screen.getByRole('button', { name: 'Готово' }))
    expect(screen.getByText(/Заполните ФИО и должность/)).toBeInTheDocument()
    expect(posted('/roster-changes')).toEqual([])
    expect(posted('/ack')).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Убрать строку' }))
    expect(screen.queryByRole('textbox', { name: 'ФИО нового сотрудника' })).not.toBeInTheDocument()
  })

  it('should_keep_the_window_when_the_changes_do_not_reach_the_server', async () => {
    rosterChangesStatus = 500
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Сотрудники ПССИ' })

    await user.click(screen.getByRole('button', { name: 'Вычеркнуть: Улуков Улан' }))
    await user.click(screen.getByRole('button', { name: 'Готово' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Не получилось сохранить правки на сайте/,
    )
    expect(posted('/ack')).toEqual([])
    expect(screen.getByRole('dialog', { name: /Проверьте список сотрудников/ })).toBeInTheDocument()
  })

  it('should_open_the_secondment_over_the_roster', async () => {
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Сотрудники ПССИ' })

    await user.click(
      screen.getByRole('button', { name: 'Гостев Гоша: прикомандирован из Сокулук районунун САКБ' }),
    )
    const secondment = await screen.findByRole('dialog', { name: /Прикомандирован/ })
    expect(within(secondment).getByRole('combobox')).toHaveTextContent('Сокулук районунун САКБ')
    await user.click(within(secondment).getByRole('button', { name: 'Отмена' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /Прикомандирован/ })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('dialog', { name: /Проверьте список сотрудников/ })).toBeInTheDocument()
  })

  // Переход по ссылке WhatsApp ничего не отвечает: свой список могут прислать иначе.
  it('should_not_answer_when_the_whatsapp_link_is_opened', async () => {
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    fireEvent.click(
      await screen.findByRole('link', { name: 'Написать в WhatsApp +996 551 356 350' }),
    )
    expect(posted('/ack')).toEqual([])
    expect(screen.getByRole('dialog', { name: /Проверьте список сотрудников/ })).toBeInTheDocument()
  })

  it('should_show_the_kyrgyz_text_on_the_kyrgyz_site', async () => {
    await act(() => i18next.changeLanguage('ky'))
    pending = [ROSTER]
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<MandatoryNoticeGate languageSwitcher={null} />)

    expect(
      await screen.findByRole('dialog', { name: /Кызматкерлердин тизмесин текшериңиз/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Дал келбесе, Word WhatsAppка')).toBeInTheDocument()
    // Номера в кыргызском тексте нет — ссылка отдельной строкой.
    expect(
      screen.getByRole('link', { name: 'WhatsAppка жазуу +996551356350' }),
    ).toHaveAttribute('href', 'https://wa.me/996551356350')
    expect(screen.getByRole('button', { name: 'Даяр' })).toBeInTheDocument()
  })
})
