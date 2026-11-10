import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { useNearViewport } from './use-near-viewport'

function Probe({ margin }: { margin?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useNearViewport(ref, margin)
  return <div ref={ref}>{near ? 'near' : 'far'}</div>
}

type Callback = (entries: Array<{ isIntersecting: boolean }>) => void

function stubObserver() {
  const instances: Array<{
    callback: Callback
    options: IntersectionObserverInit | undefined
    observe: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn()
      disconnect = vi.fn()
      constructor(callback: Callback, options?: IntersectionObserverInit) {
        instances.push({ callback, options, observe: this.observe, disconnect: this.disconnect })
      }
    },
  )
  return instances
}

describe('useNearViewport', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('без IntersectionObserver сразу считает элемент видимым', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    render(<Probe />)
    expect(screen.getByText('near')).toBeInTheDocument()
  })

  it('ждёт пересечения с запасом и после него перестаёт следить', () => {
    const observers = stubObserver()
    render(<Probe margin="500px" />)
    expect(screen.getByText('far')).toBeInTheDocument()
    expect(observers).toHaveLength(1)
    expect(observers[0].options?.rootMargin).toBe('500px 0px')
    expect(observers[0].observe).toHaveBeenCalledTimes(1)

    act(() => observers[0].callback([{ isIntersecting: false }]))
    expect(screen.getByText('far')).toBeInTheDocument()

    act(() => observers[0].callback([{ isIntersecting: true }]))
    expect(screen.getByText('near')).toBeInTheDocument()
    expect(observers[0].disconnect).toHaveBeenCalled()
    expect(observers).toHaveLength(1)
  })
})
