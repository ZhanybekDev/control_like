import { createRef } from 'react'
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePanelHeight } from './use-panel-height'

/**
 * Наблюдатель под управлением теста: запоминает, за кем следят, и даёт
 * позвать колбэк руками. Глобальная заглушка из `vitest.setup.ts` ничего не
 * делает — на ней проходит и сломанный вариант, который следил за `body`.
 */
class FakeResizeObserver {
  static watched: Element[] = []
  static fire: () => void = () => {}

  constructor(callback: ResizeObserverCallback) {
    FakeResizeObserver.fire = () => {
      callback([], this as unknown as ResizeObserver)
    }
  }

  observe(target: Element): void {
    FakeResizeObserver.watched.push(target)
  }
  unobserve(): void {}
  disconnect(): void {
    FakeResizeObserver.watched = []
  }
}

const original = globalThis.ResizeObserver

/** Страница как в приложении: полотно лежит внутри двух блоков. */
function mountPage(): { panel: HTMLElement; outer: HTMLElement } {
  const outer = document.createElement('div')
  const inner = document.createElement('div')
  const panel = document.createElement('div')
  inner.append(panel)
  outer.append(inner)
  document.body.append(outer)
  return { panel, outer }
}

const topAt = (element: HTMLElement, top: number): void => {
  element.getBoundingClientRect = () => ({ top }) as DOMRect
}

afterEach(() => {
  globalThis.ResizeObserver = original
  FakeResizeObserver.watched = []
  document.body.innerHTML = ''
})

describe('usePanelHeight', () => {
  const bind = (panel: HTMLElement): void => {
    globalThis.ResizeObserver =
      FakeResizeObserver as unknown as typeof ResizeObserver
    const { result, rerender } = renderHook(() =>
      usePanelHeight(createRef<HTMLElement>()),
    )
    result.current(panel)
    rerender()
  }

  it('should_write_the_offset_as_soon_as_the_panel_appears', () => {
    const { panel } = mountPage()
    topAt(panel, 224)

    bind(panel)

    expect(panel.style.getPropertyValue('--org-panel-top')).toBe('224px')
  })

  // Тот самый случай: список «без должности» приезжает своим запросом и
  // встаёт над полотном. Сам размер полотна не меняется — меняется высота
  // того, что его содержит.
  it('should_remeasure_when_a_block_above_the_panel_changes_the_page', () => {
    const { panel } = mountPage()
    topAt(panel, 224)
    bind(panel)

    topAt(panel, 324)
    FakeResizeObserver.fire()

    expect(panel.style.getPropertyValue('--org-panel-top')).toBe('324px')
  })

  // Оболочка держит `body` в `min-h-dvh`: его размер от содержимого не зависит,
  // и наблюдатель на нём о сдвиге полотна не узнаёт.
  it('should_watch_the_ancestors_of_the_panel_and_not_the_page', () => {
    const { panel, outer } = mountPage()
    topAt(panel, 224)

    bind(panel)

    expect(FakeResizeObserver.watched).toContain(panel.parentElement)
    expect(FakeResizeObserver.watched).toContain(outer)
    expect(FakeResizeObserver.watched).not.toContain(panel)
  })

  it('should_remeasure_when_the_window_changes_size', () => {
    const { panel } = mountPage()
    topAt(panel, 224)
    bind(panel)

    topAt(panel, 180)
    window.dispatchEvent(new Event('resize'))

    expect(panel.style.getPropertyValue('--org-panel-top')).toBe('180px')
  })

  it('should_stop_watching_when_the_tree_goes_away', () => {
    const { panel } = mountPage()
    topAt(panel, 224)
    globalThis.ResizeObserver =
      FakeResizeObserver as unknown as typeof ResizeObserver
    const { result, rerender, unmount } = renderHook(() =>
      usePanelHeight(createRef<HTMLElement>()),
    )
    result.current(panel)
    rerender()
    const disconnect = vi.spyOn(FakeResizeObserver.prototype, 'disconnect')

    unmount()

    expect(disconnect).toHaveBeenCalled()
    disconnect.mockRestore()
  })
})
