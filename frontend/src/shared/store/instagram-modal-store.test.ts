import { beforeEach, describe, expect, it } from 'vitest'
import { useInstagramModalStore } from './instagram-modal-store'

const state = () => useInstagramModalStore.getState()

describe('useInstagramModalStore', () => {
  beforeEach(() => {
    useInstagramModalStore.setState({ open: false, tab: 'auto' })
  })

  it('should_open_on_the_requested_tab', () => {
    state().setOpen(true, 'graph')
    expect(state()).toMatchObject({ open: true, tab: 'graph' })
  })

  // Обработчики протухших cookie открывают диалог без вкладки — им нужен
  // автовход, а не вкладка, оставшаяся с прошлого раза.
  it('should_reopen_on_auto_when_no_tab_is_given', () => {
    state().setOpen(true, 'graph')
    state().setOpen(false)
    state().setOpen(true)
    expect(state().tab).toBe('auto')
  })

  // За время анимации закрытия содержимое вкладки не должно подмениться.
  it('should_keep_the_tab_while_closing', () => {
    state().setOpen(true, 'graph')
    state().setOpen(false)
    expect(state()).toMatchObject({ open: false, tab: 'graph' })
  })

  it('should_switch_tabs_without_closing', () => {
    state().setOpen(true)
    state().setTab('manual')
    expect(state()).toMatchObject({ open: true, tab: 'manual' })
  })
})
