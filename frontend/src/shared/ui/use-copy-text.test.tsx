import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, screen } from '@testing-library/react'
import { ToastProvider } from './toast'
import { useCopyText } from './use-copy-text'

const wrapper = ({ children }: { children: ReactNode }) => <ToastProvider>{children}</ToastProvider>

function stubClipboard(writeText: (text: string) => Promise<void>): void {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
}

describe('useCopyText', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_write_the_text_and_say_so_when_asked', async () => {
    const writeText = vi.fn(async () => undefined)
    stubClipboard(writeText)
    const { result } = renderHook(() => useCopyText(), { wrapper })
    await act(async () => result.current('Счёт готов', 'Скопировано 1 сообщение'))
    expect(writeText).toHaveBeenCalledWith('Счёт готов')
    expect(await screen.findByText('Скопировано 1 сообщение')).toBeTruthy()
  })

  it('should_stay_quiet_on_success_without_a_title', async () => {
    stubClipboard(vi.fn(async () => undefined))
    const { result } = renderHook(() => useCopyText(), { wrapper })
    await act(async () => result.current('ссылка'))
    expect(screen.queryByText('Не удалось скопировать')).toBeNull()
  })

  it('should_report_a_refused_clipboard_instead_of_failing_silently', async () => {
    stubClipboard(vi.fn(async () => Promise.reject(new DOMException('denied', 'NotAllowedError'))))
    const { result } = renderHook(() => useCopyText(), { wrapper })
    await act(async () => result.current('текст'))
    expect(await screen.findByText('Не удалось скопировать')).toBeTruthy()
  })

  it('should_report_a_browser_without_clipboard_access', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    const { result } = renderHook(() => useCopyText(), { wrapper })
    await act(async () => result.current('текст'))
    expect(await screen.findByText('Не удалось скопировать')).toBeTruthy()
  })
})
