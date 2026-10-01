import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@/shared/ui/toast'
import { renderWithProviders, stubFetchJson } from '@/shared/lib/test-utils'
import type { ChatMessage } from '@/entities/chat'
import { chatMessage } from '@/entities/chat/lib/test-fixtures'
import { MessageContextMenu } from './message-actions-menu'
import type { MessageActions } from './message-bubble'

const BODY = 'Отчёт за сентябрь готов'
const LONG_PRESS_CLASSES = ['pointer-coarse:select-none', 'pointer-coarse:[-webkit-touch-callout:none]']

// Пункт срабатывает после закрытия меню (см. useAfterClose), а закрытие у
// Radix асинхронное — результат ждём, а не проверяем сразу после щелчка.
async function chooseSelectText(row: HTMLElement) {
  const user = userEvent.setup()
  fireEvent.contextMenu(row)
  await user.click(await screen.findByRole('menuitem', { name: 'Выделить текст' }))
  await waitFor(() => expect(window.getSelection()?.toString()).toBe(BODY))
}

const actions: MessageActions = {
  onReply: vi.fn(),
  onForward: vi.fn(),
  onForwardAttachment: vi.fn(),
  onCopyImage: vi.fn(),
  onStartSelection: vi.fn(),
  onSelectMessages: vi.fn(),
  onToggleAttachment: vi.fn(),
  onToggleSelected: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onReaders: vi.fn(),
  onOpenMedia: vi.fn(),
  onJumpTo: vi.fn(),
}

function stubPointer(coarse: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: coarse && query === '(pointer: coarse)',
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )
}

function renderMessage(
  message: ChatMessage = chatMessage({ id: 1, body: BODY }),
  { mine = false }: { mine?: boolean } = {},
) {
  renderWithProviders(
    <ToastProvider>
      <MessageContextMenu
        message={message}
        mine={mine}
        own={false}
        cabinets={new Map()}
        actions={actions}
        disabled={false}
      >
        <div data-testid="row">
          <p data-message-text>{message.body}</p>
        </div>
      </MessageContextMenu>
    </ToastProvider>,
  )
  return screen.getByTestId('row')
}

describe('MessageContextMenu on a touch screen', () => {
  beforeEach(() => stubPointer(true))
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.getSelection()?.removeAllRanges()
  })

  it('should_leave_long_press_to_the_menu_instead_of_native_selection', () => {
    const row = renderMessage()
    for (const name of LONG_PRESS_CLASSES) expect(row).toHaveClass(name)
  })

  it('should_select_whole_message_text_when_select_text_is_chosen', async () => {
    const row = renderMessage()
    await chooseSelectText(row)
    for (const name of LONG_PRESS_CLASSES) expect(row).not.toHaveClass(name)
  })

  it('should_give_long_press_back_to_the_menu_when_selection_is_cleared', async () => {
    const row = renderMessage()
    await chooseSelectText(row)

    act(() => {
      window.getSelection()?.removeAllRanges()
      document.dispatchEvent(new Event('selectionchange'))
    })

    await waitFor(() => {
      for (const name of LONG_PRESS_CLASSES) expect(row).toHaveClass(name)
    })
  })

  it('should_open_readers_as_a_window_instead_of_a_submenu_that_overflows', async () => {
    stubFetchJson([])
    const user = userEvent.setup()
    const row = renderMessage(chatMessage({ id: 3, body: BODY }), { mine: true })
    fireEvent.contextMenu(row)
    const readers = await screen.findByRole('menuitem', { name: /Кто прочитал/ })
    expect(readers).not.toHaveAttribute('aria-haspopup')
    await user.click(readers)
    await waitFor(() => expect(actions.onReaders).toHaveBeenCalledWith(3))
  })

  it('should_not_offer_select_text_for_message_without_text', async () => {
    const row = renderMessage(chatMessage({ id: 2, kind: 'media', body: '' }))
    fireEvent.contextMenu(row)
    await screen.findByRole('menuitem', { name: 'Ответить' })
    expect(screen.queryByRole('menuitem', { name: 'Выделить текст' })).not.toBeInTheDocument()
  })
})

describe('MessageContextMenu with a mouse', () => {
  beforeEach(() => stubPointer(false))
  afterEach(() => vi.restoreAllMocks())

  it('should_not_offer_select_text_because_mouse_selects_natively', async () => {
    const row = renderMessage()
    fireEvent.contextMenu(row)
    await screen.findByRole('menuitem', { name: 'Ответить' })
    expect(screen.queryByRole('menuitem', { name: 'Выделить текст' })).not.toBeInTheDocument()
  })
})
