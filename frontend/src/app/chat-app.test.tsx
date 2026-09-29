import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useLocation } from 'react-router-dom'
import '@/shared/i18n'
import { chatApi } from '@/entities/chat'
import { ChatApp } from './chat-app'

// Страница чатов — отдельная история; здесь важно, куда и с чем она открылась.
vi.mock('@/pages/chats', () => ({
  ChatsPage: () => <p>chats at {useLocation().pathname}</p>,
}))
vi.mock('./providers/realtime-bridge', () => ({ RealtimeBridge: () => null }))

const webApp = {
  initData: '',
  colorScheme: 'dark' as const,
  ready: vi.fn(),
  expand: vi.fn(),
  close: vi.fn(),
}

describe('ChatApp', () => {
  beforeEach(() => {
    webApp.initData = ''
    window.Telegram = { WebApp: webApp }
    window.history.replaceState(null, '', '/chat-app')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.Telegram
  })

  it('should_explain_how_to_open_the_chat_outside_telegram', () => {
    const open = vi.spyOn(chatApi, 'openTelegramSession')
    render(<ChatApp />)
    expect(screen.getByText(/напишите боту \/chat/)).toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()
  })

  // Кнопка «Открыть» под уведомлением ведёт сразу в нужный тред.
  it('should_exchange_the_signature_and_open_the_thread_from_the_button', async () => {
    webApp.initData = 'auth_date=1&hash=abc'
    window.history.replaceState(null, '', '/chat-app?peer=10')
    const open = vi
      .spyOn(chatApi, 'openTelegramSession')
      .mockResolvedValue({ language: 'ru' })
    render(<ChatApp />)
    expect(await screen.findByText('chats at /chats/10')).toBeInTheDocument()
    expect(open).toHaveBeenCalledWith('auth_date=1&hash=abc')
    expect(webApp.ready).toHaveBeenCalled()
  })

  it('should_show_why_the_server_refused_to_let_in', async () => {
    webApp.initData = 'auth_date=1&hash=abc'
    vi.spyOn(chatApi, 'openTelegramSession').mockRejectedValue(
      new Error('Вам не назначен кабинет'),
    )
    render(<ChatApp />)
    expect(await screen.findByText('Вам не назначен кабинет')).toBeInTheDocument()
  })
})
