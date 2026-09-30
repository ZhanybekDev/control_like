import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, useLocation } from 'react-router-dom'
import '@/shared/i18n'
import { ApiError } from '@/shared/api'
import { MiniApp } from './miniapp'

const openMiniAppSession = vi.fn()

// Экраны — отдельные истории; здесь важно, куда и с чем приложение открылось и
// куда ведёт кнопка «Назад» Telegram.
function Where() {
  return <p>screen {useLocation().pathname}</p>
}

vi.mock('@/pages/miniapp', async (importActual) => ({
  ...(await importActual<typeof import('@/pages/miniapp')>()),
  openMiniAppSession: (initData: string) => openMiniAppSession(initData),
  MiniAppHome: () => (
    <>
      <Where />
      <Link to="/tasks">tasks</Link>
    </>
  ),
  MiniAppKpd: Where,
  MiniAppKpdDay: Where,
  MiniAppTasks: () => (
    <>
      <Where />
      <Link to="/tasks/5">task 5</Link>
    </>
  ),
  MiniAppTask: Where,
}))
vi.mock('@/pages/chats', () => ({ ChatsPage: Where }))
vi.mock('./providers/realtime-bridge', () => ({ RealtimeBridge: () => null }))

/** Двойник кнопки «Назад» Telegram: помнит, видна ли и что по ней вызовется. */
function fakeBackButton() {
  const handlers = new Set<() => void>()
  const button = {
    visible: false,
    show: vi.fn(() => {
      button.visible = true
    }),
    hide: vi.fn(() => {
      button.visible = false
    }),
    onClick: vi.fn((handler: () => void) => handlers.add(handler)),
    offClick: vi.fn((handler: () => void) => handlers.delete(handler)),
    press: () => act(() => handlers.forEach((handler) => handler())),
  }
  return button
}

const SESSION = { userId: 5, fullName: 'Осмонова Анна', language: 'ru' }

let backButton = fakeBackButton()
const webApp = {
  initData: '',
  colorScheme: 'dark' as const,
  ready: vi.fn(),
  expand: vi.fn(),
  close: vi.fn(),
  get BackButton() {
    return backButton
  },
}

function openAt(search: string) {
  webApp.initData = 'auth_date=1&hash=abc'
  window.history.replaceState(null, '', `/app${search}`)
  openMiniAppSession.mockResolvedValue(SESSION)
  render(<MiniApp />)
}

describe('MiniApp', () => {
  beforeEach(() => {
    webApp.initData = ''
    backButton = fakeBackButton()
    openMiniAppSession.mockReset()
    window.Telegram = { WebApp: webApp }
    window.history.replaceState(null, '', '/app')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.Telegram
  })

  // Вне Telegram — и с кнопки клавиатуры, которую Telegram не подписывает, —
  // войти нечем: приложение говорит, откуда его открывать.
  it('should_explain_how_to_open_the_app_without_a_signature', () => {
    render(<MiniApp />)
    expect(screen.getByText(/нажмите «Открыть» в меню бота/)).toBeInTheDocument()
    expect(openMiniAppSession).not.toHaveBeenCalled()
  })

  it('should_exchange_the_signature_and_open_the_home_screen', async () => {
    openAt('')
    expect(await screen.findByText('screen /')).toBeInTheDocument()
    expect(openMiniAppSession).toHaveBeenCalledWith('auth_date=1&hash=abc')
    expect(webApp.ready).toHaveBeenCalled()
    expect(backButton.visible).toBe(false)
  })

  // Кнопка «Открыть» под уведомлением ведёт сразу на задание.
  it('should_open_the_screen_the_bot_button_points_to', async () => {
    openAt('?to=%2Ftasks%2F12')
    expect(await screen.findByText('screen /tasks/12')).toBeInTheDocument()
  })

  it('should_ignore_a_target_the_app_does_not_have', async () => {
    openAt('?to=%2Fcontracts')
    expect(await screen.findByText('screen /')).toBeInTheDocument()
  })

  it('should_show_why_the_server_refused_to_let_in', async () => {
    webApp.initData = 'auth_date=1&hash=abc'
    openMiniAppSession.mockRejectedValue(
      new ApiError('Этот Telegram не привязан к сотруднику', 403, {
        message: 'Этот Telegram не привязан к сотруднику',
      }),
    )
    render(<MiniApp />)
    expect(
      await screen.findByText('Этот Telegram не привязан к сотруднику'),
    ).toBeInTheDocument()
  })

  // Мобильная связь оборвалась на входе: понятный текст и повтор без
  // закрытия приложения.
  it('should_retry_opening_the_session_after_a_lost_connection', async () => {
    webApp.initData = 'auth_date=1&hash=abc'
    window.history.replaceState(null, '', '/app')
    openMiniAppSession
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(SESSION)
    render(<MiniApp />)
    const user = userEvent.setup()

    expect(
      await screen.findByText('Связь прервалась. Проверьте интернет и попробуйте снова.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(await screen.findByText('screen /')).toBeInTheDocument()
    expect(openMiniAppSession).toHaveBeenCalledTimes(2)
  })

  it('should_not_offer_a_retry_without_a_telegram_signature', () => {
    render(<MiniApp />)
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeNull()
  })

  // Открыто кнопкой бота — истории нет, «назад» поднимается на уровень выше,
  // а не молчит.
  it('should_go_up_a_level_from_a_screen_opened_by_the_bot', async () => {
    openAt('?to=%2Ftasks%2F12')
    await screen.findByText('screen /tasks/12')
    expect(backButton.visible).toBe(true)

    backButton.press()
    expect(await screen.findByText('screen /tasks')).toBeInTheDocument()

    backButton.press()
    expect(await screen.findByText('screen /')).toBeInTheDocument()
    expect(backButton.visible).toBe(false)
  })

  it('should_return_where_the_person_came_from', async () => {
    openAt('')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'tasks' }))
    await user.click(await screen.findByRole('link', { name: 'task 5' }))
    expect(await screen.findByText('screen /tasks/5')).toBeInTheDocument()

    backButton.press()
    expect(await screen.findByText('screen /tasks')).toBeInTheDocument()
    backButton.press()
    expect(await screen.findByText('screen /')).toBeInTheDocument()
  })
})
