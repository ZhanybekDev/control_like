import { beforeEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen } from '@testing-library/react'
import { PushPermissionDenied } from '@/shared/api'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { WebPushState } from '../model/use-web-push'
import { WebPushToggle } from './web-push-toggle'

const push = {
  state: 'off' as WebPushState,
  error: null as Error | null,
  busy: false,
  enable: vi.fn(),
  disable: vi.fn(),
}

vi.mock('../model/use-web-push', () => ({ useWebPush: () => push }))

describe('WebPushToggle', () => {
  beforeEach(() => {
    push.state = 'off'
    push.error = null
    push.busy = false
    vi.clearAllMocks()
  })

  it('should_render_nothing_where_web_push_cannot_work', () => {
    push.state = 'unavailable'
    const { container } = renderWithProviders(<WebPushToggle />)
    expect(container).toBeEmptyDOMElement()
  })

  it('should_ask_for_notifications_only_when_the_switch_is_pressed', async () => {
    renderWithProviders(<WebPushToggle />)
    expect(push.enable).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('switch', { name: /Уведомления в браузере/ }))
    expect(push.enable).toHaveBeenCalledTimes(1)
  })

  it('should_turn_notifications_off_from_the_same_switch', async () => {
    push.state = 'on'
    renderWithProviders(<WebPushToggle />)
    const toggle = screen.getByRole('switch', { name: /Уведомления в браузере/ })
    expect(toggle).toBeChecked()
    await userEvent.click(toggle)
    expect(push.disable).toHaveBeenCalledTimes(1)
  })

  // Запрет в браузере сайт снять не может — только объяснить, где это сделать.
  it('should_explain_a_browser_block_and_keep_the_switch_locked', () => {
    push.state = 'denied'
    renderWithProviders(<WebPushToggle />)
    expect(screen.getByRole('switch')).toBeDisabled()
    expect(screen.getByText(/Запрещены в настройках браузера/)).toBeInTheDocument()
  })

  it('should_say_when_the_permission_prompt_was_dismissed', () => {
    push.error = new PushPermissionDenied()
    renderWithProviders(<WebPushToggle />)
    expect(screen.getByRole('alert')).toHaveTextContent('Браузер не разрешил уведомления')
  })
})
