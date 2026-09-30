import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Состояние внимания — одно на вкладку, поэтому каждый тест берёт модуль
// заново: иначе простой из прошлого теста перетёк бы в следующий.
async function freshAttention() {
  vi.resetModules()
  return import('./attention')
}

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
}

describe('attention', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    setVisibility('visible')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('should_count_a_just_opened_focused_window_as_attentive', async () => {
    const { isAttentive } = await freshAttention()
    expect(isAttentive()).toBe(true)
  })

  it('should_lose_attention_after_the_idle_period_and_regain_it_on_movement', async () => {
    const { isAttentive, IDLE_AFTER_MS } = await freshAttention()
    expect(isAttentive()).toBe(true)

    vi.advanceTimersByTime(IDLE_AFTER_MS - 1000)
    window.dispatchEvent(new Event('pointermove'))
    vi.advanceTimersByTime(IDLE_AFTER_MS - 1000)
    // Движение посреди срока продлевает его — человек всё ещё здесь.
    expect(isAttentive()).toBe(true)

    vi.advanceTimersByTime(1000)
    expect(isAttentive()).toBe(false)

    window.dispatchEvent(new Event('keydown'))
    expect(isAttentive()).toBe(true)
  })

  it('should_not_be_attentive_while_the_window_is_not_focused', async () => {
    const { isAttentive } = await freshAttention()
    vi.mocked(document.hasFocus).mockReturnValue(false)
    window.dispatchEvent(new Event('blur'))
    expect(isAttentive()).toBe(false)

    // Мышь, проехавшая над окном без фокуса, — ещё не чтение.
    window.dispatchEvent(new Event('pointermove'))
    expect(isAttentive()).toBe(false)

    vi.mocked(document.hasFocus).mockReturnValue(true)
    window.dispatchEvent(new Event('focus'))
    expect(isAttentive()).toBe(true)
  })

  it('should_not_take_a_scroll_by_the_app_itself_for_reading', async () => {
    const { isAttentive, IDLE_AFTER_MS } = await freshAttention()
    expect(isAttentive()).toBe(true)
    vi.advanceTimersByTime(IDLE_AFTER_MS)
    expect(isAttentive()).toBe(false)
    window.dispatchEvent(new Event('scroll'))
    expect(isAttentive()).toBe(false)
  })

  it('should_not_be_attentive_on_a_hidden_tab', async () => {
    const { isAttentive } = await freshAttention()
    setVisibility('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(isAttentive()).toBe(false)
  })
})
