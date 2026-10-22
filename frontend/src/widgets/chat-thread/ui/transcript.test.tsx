import { createRef, type ReactNode, type Ref } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import type { VirtualizerHandle } from 'virtua'
import { chatMessage } from '@/entities/chat/lib/test-fixtures'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { TranscriptItem } from '../lib/series'
import type { BubbleContext } from './message-bubble'
import { Transcript, type TranscriptHandle } from './transcript'

const measurements = vi.hoisted(() => ({ scrollSize: 80, viewportSize: 600, scrollOffset: 0 }))

vi.mock('virtua', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    Virtualizer: ({
      ref,
      data,
      children,
    }: {
      ref: Ref<VirtualizerHandle>
      data: TranscriptItem[]
      children: (item: TranscriptItem) => ReactNode
    }) => {
      useImperativeHandle(
        ref,
        () =>
          ({
            get scrollSize() {
              return measurements.scrollSize
            },
            get viewportSize() {
              return measurements.viewportSize
            },
            get scrollOffset() {
              return measurements.scrollOffset
            },
            findItemIndex: () => 0,
            scrollToIndex: vi.fn(),
          }) as unknown as VirtualizerHandle,
      )
      return data.map(children)
    },
  }
})
vi.mock('./message-bubble', () => ({
  MessageBubble: ({ message }: { message: { body: string } }) => <p>{message.body}</p>,
}))
vi.mock('../lib/drag-select', () => ({ useDragSelect: () => {} }))

const context: BubbleContext = {
  selfId: 2,
  myCabinetId: 2,
  peerReadSeq: 0,
  cabinets: new Map(),
  readersOf: null,
  selection: null,
  actions: {} as BubbleContext['actions'],
}
const props = () => ({
  ref: createRef<TranscriptHandle>(),
  context,
  firstUnreadSeq: null,
  hasOlder: false,
  loadingOlder: false,
  onLoadOlder: vi.fn(),
  onVisibleSeqChange: vi.fn(),
})
beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(measurements, { scrollSize: 80, viewportSize: 600, scrollOffset: 0 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Видимая часть ленты и прочтение', () => {
  it('сообщает видимый seq после загрузки истории и при новом сообщении', async () => {
    const input = props()
    const { onVisibleSeqChange } = input
    const view = renderWithProviders(<Transcript {...input} messages={[]} />)
    view.rerender(<Transcript {...input} messages={[chatMessage({ id: 1, author: null })]} />)
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(onVisibleSeqChange).toHaveBeenLastCalledWith(1)
    onVisibleSeqChange.mockClear()
    view.rerender(
      <Transcript
        {...input}
        messages={[chatMessage({ id: 1, author: null }), chatMessage({ id: 2, author: null })]}
      />,
    )
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(onVisibleSeqChange).toHaveBeenLastCalledWith(2)
  })
  it('передаёт правильный seq при новом сообщении в уже открытой истории', async () => {
    const input = props()
    const view = renderWithProviders(<Transcript {...input} messages={[chatMessage({ id: 1 })]} />)
    await act(() => vi.advanceTimersByTimeAsync(100))
    input.onVisibleSeqChange.mockClear()
    view.rerender(
      <Transcript {...input} messages={[chatMessage({ id: 1 }), chatMessage({ id: 2 })]} />,
    )
    expect(input.onVisibleSeqChange).toHaveBeenLastCalledWith(2)
  })
  it('не считает длинную серию прочитанной за нижним краем экрана', async () => {
    measurements.scrollSize = 1000
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const seq = Number(this.dataset.seq)
      return new DOMRect(0, seq ? seq * 300 - 200 : 0, 400, seq ? 300 : 600)
    })
    const input = props()
    renderWithProviders(
      <Transcript {...input} messages={[1, 2, 3].map((id) => chatMessage({ id }))} />,
    )
    expect(input.onVisibleSeqChange).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(input.onVisibleSeqChange).toHaveBeenLastCalledWith(2)
  })
  it('пересчитывает видимое после resize и пропускает нулевую высоту', async () => {
    let resize!: ResizeObserverCallback
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resize = callback
        }
        observe() {}
        disconnect() {}
      },
    )
    measurements.viewportSize = 0
    const input = props()
    renderWithProviders(<Transcript {...input} messages={[chatMessage({ id: 1, author: null })]} />)
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(input.onVisibleSeqChange).not.toHaveBeenCalled()
    measurements.viewportSize = 600
    act(() => resize([], {} as ResizeObserver))
    await act(() => vi.advanceTimersByTimeAsync(20))
    expect(input.onVisibleSeqChange).toHaveBeenLastCalledWith(1)
  })
})
