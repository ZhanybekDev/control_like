import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { stubCamera, stubMediaRecorder } from '@/shared/lib/test-utils'
import { pickRecorderMime, useCameraRecorder } from './use-camera-recorder'

const supports = (types: string[]) => (type: string) => types.includes(type)

describe('pickRecorderMime', () => {
  // Safari пишет только MP4: WebM в нём бросает NotSupportedError.
  it('should_pick_mp4_where_only_mp4_is_supported', () => {
    expect(pickRecorderMime(supports(['video/mp4;codecs=avc1,mp4a.40.2']))).toBe(
      'video/mp4;codecs=avc1,mp4a.40.2',
    )
  })

  it('should_pick_vp9_webm_in_chrome', () => {
    expect(pickRecorderMime(supports(['video/webm;codecs=vp9,opus', 'video/webm']))).toBe(
      'video/webm;codecs=vp9,opus',
    )
  })

  it('should_prefer_mp4_when_both_are_supported', () => {
    expect(
      pickRecorderMime(supports(['video/webm', 'video/mp4;codecs=avc1,mp4a.40.2'])),
    ).toBe('video/mp4;codecs=avc1,mp4a.40.2')
  })

  it('should_return_null_when_nothing_is_supported', () => {
    expect(pickRecorderMime(() => false)).toBeNull()
  })
})

describe('useCameraRecorder', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_record_with_the_type_the_browser_supports', async () => {
    stubCamera()
    const media = stubMediaRecorder({ supported: ['video/mp4;codecs=avc1,mp4a.40.2'] })
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    act(() => {
      result.current.start()
    })

    expect(media.isTypeSupported).toHaveBeenCalled()
    expect(media.recorders[0].options?.mimeType).toBe('video/mp4;codecs=avc1,mp4a.40.2')
    expect(result.current.phase).toBe('recording')
    // Данные идут кусками раз в секунду — по ним сверяется длина ролика.
    expect(media.recorders[0].timeslice).toBe(1000)
  })

  // Во вкладке в фоне браузер придерживает таймеры: автостоп по одному
  // `setTimeout` дал бы ролик длиннее, чем принимает сервер. Длина сверяется по
  // часам `performance.now()` на каждом куске данных.
  it('should_stop_on_a_data_chunk_once_the_clock_passes_the_limit', async () => {
    vi.useFakeTimers({ toFake: ['performance'] })
    stubCamera()
    const media = stubMediaRecorder()
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    act(() => {
      result.current.start()
    })
    vi.advanceTimersByTime(29_000)
    act(() => media.recorders[0].emitChunk())
    expect(media.recorders[0].state).toBe('recording')

    vi.advanceTimersByTime(1_000)
    await act(async () => media.recorders[0].emitChunk())

    expect(media.recorders[0].state).toBe('inactive')
    expect(result.current.phase).toBe('recorded')
  })

  // Свернули браузер или погас экран — запись останавливается сразу, снятое
  // остаётся: его можно отправить или переснять.
  it('should_stop_recording_when_the_page_is_hidden', async () => {
    stubCamera()
    const media = stubMediaRecorder()
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    act(() => {
      result.current.start()
    })
    vi.spyOn(Document.prototype, 'visibilityState', 'get').mockReturnValue('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(media.recorders[0].state).toBe('inactive')
    expect(result.current.phase).toBe('recorded')
  })

  it('should_not_start_once_the_camera_is_released', async () => {
    stubCamera()
    const media = stubMediaRecorder()
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    act(() => result.current.release())
    let started = true
    act(() => {
      started = result.current.start()
    })

    expect(started).toBe(false)
    expect(media.recorders).toHaveLength(0)
  })

  it('should_hand_back_the_recording_and_release_the_camera_on_stop', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    act(() => {
      result.current.start()
    })
    await act(async () => result.current.stop())

    expect(result.current.phase).toBe('recorded')
    expect(result.current.recording?.blob.type).toBe('video/webm;codecs=vp9,opus')
    expect(result.current.recording?.url).toBe('blob:recording')
    expect(camera.released()).toBe(true)
  })

  it('should_fail_as_unsupported_when_no_container_is_supported', async () => {
    const camera = stubCamera()
    stubMediaRecorder({ supported: [] })
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    act(() => {
      result.current.start()
    })

    expect(result.current.phase).toBe('failed')
    expect(result.current.failure?.kind).toBe('unsupported')
    expect(camera.released()).toBe(true)
  })

  it('should_release_the_camera_on_unmount', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    const { result, unmount } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())
    unmount()

    expect(camera.released()).toBe(true)
  })

  // Разрешение на камеру пришло, когда диалог уже закрыли: такой поток гасится
  // сразу, иначе индикатор камеры горел бы, а погасить его было бы некому.
  it('should_stop_a_stream_that_arrives_after_release', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    let grant: (stream: MediaStream) => void = () => undefined
    camera.getUserMedia.mockImplementationOnce(
      () => new Promise<MediaStream>((resolve) => (grant = resolve)) as never,
    )
    const late = { stop: vi.fn() }
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    let opening: Promise<void> = Promise.resolve()
    act(() => {
      opening = result.current.open()
    })
    act(() => result.current.release())
    await act(async () => {
      grant({ getTracks: () => [late] } as unknown as MediaStream)
      await opening
    })

    expect(late.stop).toHaveBeenCalled()
    expect(result.current.phase).toBe('idle')
  })

  it('should_explain_a_missing_camera', async () => {
    const camera = stubCamera()
    stubMediaRecorder()
    camera.getUserMedia.mockRejectedValueOnce(new DOMException('none', 'NotFoundError'))
    const { result } = renderHook(() => useCameraRecorder({ maxDurationMs: 30_000 }))

    await act(() => result.current.open())

    expect(result.current.failure).toEqual({ kind: 'notFound', message: null })
  })
})
