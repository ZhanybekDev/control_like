import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { AttachmentView } from '../model/types'
import { usePendingUploads } from './use-pending-uploads'

const cancelUpload = vi.fn<(id: string) => Promise<void>>(() => Promise.resolve())
const apiDeleteOnPageExit = vi.fn<(path: string) => void>()

vi.mock('../api/chat-api', () => ({
  chatApi: { cancelUpload: (id: string) => cancelUpload(id) },
}))
vi.mock('@/shared/api', async (importActual) => ({
  ...(await importActual<typeof import('@/shared/api')>()),
  apiDeleteOnPageExit: (path: string) => apiDeleteOnPageExit(path),
}))

interface UploadCall {
  id: string
  signal: AbortSignal
  /** Части докачаны, сервер подтверждает загрузку — отмену уже не слушают. */
  confirming: boolean
  finish: () => void
}

const calls: UploadCall[] = []

// Загрузка на сервер подменена: тест сам решает, когда сервер завёл загрузку
// и когда подтвердил её. Отмену `uploadFile` слушает так же, как настоящий.
vi.mock('./upload', async (importActual) => {
  const actual = await importActual<typeof import('./upload')>()
  return {
    ...actual,
    uploadFile: (
      _file: Blob,
      name: string,
      _as: string,
      options: { signal: AbortSignal; onStarted?: (id: string) => void },
    ) =>
      new Promise<AttachmentView>((resolve, reject) => {
        const id = `att-${calls.length + 1}`
        options.onStarted?.(id)
        const call: UploadCall = {
          id,
          signal: options.signal,
          confirming: false,
          finish: () => resolve({ id, name } as unknown as AttachmentView),
        }
        options.signal.addEventListener('abort', () => {
          if (!call.confirming) reject(new actual.UploadCancelled())
        })
        calls.push(call)
      }),
  }
})

const file = (name: string) => new File(['x'], name, { type: 'text/plain' })

/** Файл выбран и докачан до конца. */
async function readyUpload() {
  const hook = renderHook(() => usePendingUploads())
  act(() => hook.result.current.add([file('act.pdf')]))
  await waitFor(() => expect(calls).toHaveLength(1))
  act(() => calls[0].finish())
  await waitFor(() => expect(hook.result.current.ready).toHaveLength(1))
  return hook
}

describe('usePendingUploads — передумал', () => {
  beforeEach(() => {
    calls.length = 0
    cancelUpload.mockClear()
    apiDeleteOnPageExit.mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should_delete_a_finished_upload_removed_by_the_cross', async () => {
    const hook = await readyUpload()
    const [item] = hook.result.current.items

    act(() => hook.result.current.remove(item.key))

    expect(cancelUpload).toHaveBeenCalledWith('att-1')
    expect(hook.result.current.items).toEqual([])
  })

  // Недокачанную обрывает отмена — `uploadFile` сам просит сервер её забыть.
  it('should_abort_a_file_still_uploading', async () => {
    const hook = renderHook(() => usePendingUploads())
    act(() => hook.result.current.add([file('big.mov')]))
    await waitFor(() => expect(calls).toHaveLength(1))

    act(() => hook.result.current.remove(hook.result.current.items[0].key))

    expect(calls[0].signal.aborted).toBe(true)
    expect(hook.result.current.items).toEqual([])
  })

  // Подтверждение загрузки отмену не слушает: убранный в этот миг файл
  // докачивается никому не нужным и не должен остаться на сервере.
  it('should_delete_a_file_removed_while_the_server_confirmed_it', async () => {
    const hook = renderHook(() => usePendingUploads())
    act(() => hook.result.current.add([file('act.pdf')]))
    await waitFor(() => expect(calls).toHaveLength(1))
    const call = calls[0]
    call.confirming = true

    act(() => hook.result.current.remove(hook.result.current.items[0].key))
    await act(async () => call.finish())

    await waitFor(() => expect(cancelUpload).toHaveBeenCalledWith('att-1'))
  })

  it('should_delete_unsent_files_when_the_thread_closes', async () => {
    const hook = await readyUpload()

    hook.unmount()

    expect(cancelUpload).toHaveBeenCalledWith('att-1')
  })

  // Ушёл из треда, пока сообщение отправляется, — файл уходит в сообщение, а
  // не удаляется из-под него.
  it('should_keep_files_that_are_being_sent', async () => {
    const hook = await readyUpload()
    act(() => hook.result.current.hold([hook.result.current.items[0].key]))

    hook.unmount()

    expect(cancelUpload).not.toHaveBeenCalled()
  })

  it('should_not_delete_files_already_sent', async () => {
    const hook = await readyUpload()
    act(() => hook.result.current.take([hook.result.current.items[0].key]))

    hook.unmount()

    expect(cancelUpload).not.toHaveBeenCalled()
  })

  it('should_delete_again_after_a_failed_send', async () => {
    const hook = await readyUpload()
    const [item] = hook.result.current.items
    act(() => hook.result.current.hold([item.key]))
    act(() => hook.result.current.release([item.key]))

    hook.unmount()

    expect(cancelUpload).toHaveBeenCalledWith('att-1')
  })

  // Закрыл вкладку: обычный запрос браузер уже оборвёт — нужен keepalive, и
  // для докачанного, и для того, что ещё качается.
  it('should_delete_with_keepalive_when_the_page_closes', async () => {
    const hook = await readyUpload()
    act(() => hook.result.current.add([file('still.mov')]))
    await waitFor(() => expect(calls).toHaveLength(2))

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })

    expect(apiDeleteOnPageExit).toHaveBeenCalledWith('/chat/uploads/att-1')
    expect(apiDeleteOnPageExit).toHaveBeenCalledWith('/chat/uploads/att-2')
    expect(calls[1].signal.aborted).toBe(true)
    expect(hook.result.current.items).toEqual([])
  })

  it('should_leave_files_being_sent_when_the_page_closes', async () => {
    const hook = await readyUpload()
    act(() => hook.result.current.hold([hook.result.current.items[0].key]))

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })

    expect(apiDeleteOnPageExit).not.toHaveBeenCalled()
    expect(hook.result.current.items).toHaveLength(1)
  })
})
