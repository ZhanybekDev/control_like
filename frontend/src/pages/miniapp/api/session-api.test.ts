import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiPost } from '@/shared/api'
import {
  observedAccessState,
  queryClient,
  resumeObservedAccess,
  SESSION_CHANGE_CHANNEL,
} from '@/shared/config'
import { openMiniAppSession } from './session-api'

vi.mock('@/shared/api', () => ({ apiPost: vi.fn() }))
afterEach(() => {
  queryClient.clear()
  vi.restoreAllMocks()
})

describe('Mini App session change', () => {
  it('removes previous observation before exchanging the cookie and releases peer tabs only after completion', async () => {
    let finish!: (value: unknown) => void
    vi.mocked(apiPost).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const dispatch = vi.spyOn(window, 'dispatchEvent')
    resumeObservedAccess(observedAccessState().revision)
    queryClient.setQueryData(['chat-observed', 20, 'history'], 'previous account')
    const pending = openMiniAppSession('signed-test-init-data')
    expect(observedAccessState().ready).toBe(false)
    expect(queryClient.getQueriesData({ queryKey: ['chat-observed'] })).toEqual([])
    expect(dispatch.mock.calls.map(([event]) => (event as CustomEvent).detail)).toEqual([false])
    finish({ userId: 21 })
    await pending
    expect(
      dispatch.mock.calls.map(([event]) => [event.type, (event as CustomEvent).detail]),
    ).toEqual([
      [SESSION_CHANGE_CHANNEL, false],
      [SESSION_CHANGE_CHANNEL, true],
    ])
  })

  it('also releases peer tabs after a rejected session exchange', async () => {
    vi.mocked(apiPost).mockRejectedValueOnce(new Error('invalid signature'))
    const dispatch = vi.spyOn(window, 'dispatchEvent')
    await expect(openMiniAppSession('invalid')).rejects.toThrow('invalid signature')
    expect(dispatch.mock.calls.map(([event]) => (event as CustomEvent).detail)).toEqual([
      false,
      true,
    ])
    expect(observedAccessState().ready).toBe(false)
  })
})
