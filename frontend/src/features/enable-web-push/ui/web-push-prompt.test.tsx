import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { WebPushPrompt } from './web-push-prompt'
import type { WebPushState } from '../model/use-web-push'

const user = { id: 5, mustSetPin: false, mustChangePassword: false, missingProfile: [] as string[] }
const push = { state: 'off' as WebPushState, busy: false, error: null, enable: vi.fn() }
vi.mock('@/entities/session', () => ({ useCurrentUser: () => ({ data: user }) }))
vi.mock('../model/use-web-push', () => ({ useWebPush: () => push }))
describe('Первое предложение Push', () => {
  beforeEach(() => {
    localStorage.clear()
    push.state = 'off'
    user.missingProfile = []
    push.enable.mockClear()
  })
  it('предлагает включить, но не запрашивает разрешение без действия', async () => {
    renderWithProviders(<WebPushPrompt />)
    expect(screen.getByText('Включить уведомления в браузере?')).toBeInTheDocument()
    expect(push.enable).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Включить' }))
    expect(push.enable).toHaveBeenCalledTimes(1)
  })
  it('запоминает отказ для аккаунта и не повторяет предложение', async () => {
    const view = renderWithProviders(<WebPushPrompt />)
    await userEvent.click(screen.getByRole('button', { name: 'Не сейчас' }))
    expect(localStorage.getItem('push:offered:5')).toBe('true')
    view.unmount()
    const again = renderWithProviders(<WebPushPrompt />)
    expect(again.container).toBeEmptyDOMElement()
  })
  it('не предлагает повторно разрешить запрещённые уведомления', () => {
    push.state = 'denied'
    expect(renderWithProviders(<WebPushPrompt />).container).toBeEmptyDOMElement()
  })
  it('ошибки localStorage не мешают закрыть предложение', async () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('unavailable', 'SecurityError')
    })
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    try {
      const view = renderWithProviders(<WebPushPrompt />)
      await userEvent.click(screen.getByRole('button', { name: 'Не сейчас' }))
      expect(view.container).toBeEmptyDOMElement()
    } finally {
      read.mockRestore()
      write.mockRestore()
    }
  })
  it('доступно внутри мастера без изменения обязательной привязки Telegram', () => {
    user.missingProfile = ['telegram']
    const outside = renderWithProviders(<WebPushPrompt />)
    expect(outside.container).toBeEmptyDOMElement()
    outside.unmount()
    renderWithProviders(<WebPushPrompt embedded />)
    expect(screen.getByRole('button', { name: 'Включить' })).toBeInTheDocument()
  })
})
