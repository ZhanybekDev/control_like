import { afterEach, describe, expect, it } from 'vitest'
import { queryClient } from './query-client'
import { clearObservedAccess, observedAccessState, resumeObservedAccess, denyObservedRoom } from './observed-access'

afterEach(() => {
  clearObservedAccess()
  queryClient.clear()
})

describe('observed chat cache lifetime', () => {
  it('denies only the rejected room and keeps another permitted observation available', () => {
    const revision = observedAccessState().revision
    resumeObservedAccess(revision)
    queryClient.setQueryData(['chat-observed', 1, revision, 'room', 20, 'history'], 'revoked')
    queryClient.setQueryData(['chat-observed', 1, revision, 'room', 30, 'history'], 'permitted')
    denyObservedRoom(20)
    expect(observedAccessState().ready).toBe(true)
    expect(observedAccessState().deniedRooms.has(20)).toBe(true)
    expect(queryClient.getQueryData(['chat-observed', 1, revision, 'room', 20, 'history'])).toBeUndefined()
    expect(queryClient.getQueryData(['chat-observed', 1, revision, 'room', 30, 'history'])).toBe('permitted')
  })
  it('removes all users observation data without removing participant histories', () => {
    queryClient.setQueryData(['chat-observed', 1, 'room', 20], { body: 'private' })
    queryClient.setQueryData(['chat-observed', 2, 'room', 30], { body: 'other' })
    queryClient.setQueryData(['chat', 'history', 4], { body: 'participant' })
    const revision = observedAccessState().revision
    resumeObservedAccess(revision)
    expect(observedAccessState().ready).toBe(true)
    clearObservedAccess()
    expect(queryClient.getQueriesData({ queryKey: ['chat-observed'] })).toEqual([])
    expect(queryClient.getQueryData(['chat', 'history', 4])).toEqual({ body: 'participant' })
    expect(observedAccessState().ready).toBe(false)
    resumeObservedAccess(revision)
    expect(observedAccessState().ready).toBe(false)
  })

  it('cancels an old request and ignores its late result after the context changes', async () => {
    let resolve!: (data: string) => void
    const key = ['chat-observed', 1, 'history', 20]
    const request = queryClient
      .fetchQuery({
        queryKey: key,
        retry: false,
        queryFn: () =>
          new Promise<string>((done) => {
            resolve = done
          }),
      })
      .catch(() => 'cancelled')
    await Promise.resolve()
    clearObservedAccess()
    resolve('old personal content')
    await request
    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(queryClient.getQueriesData({ queryKey: ['chat-observed'] })).toEqual([])
  })
})
