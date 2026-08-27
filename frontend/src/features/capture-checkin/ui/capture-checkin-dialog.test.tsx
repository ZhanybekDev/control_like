import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, stubCamera } from '@/shared/lib/test-utils'
import { CaptureCheckinDialog } from './capture-checkin-dialog'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => jsonResponse({ screen: 'open', shift: null, message: 'ок' })),
  )
}

async function open(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /отметить приход/i }))
  await screen.findByRole('dialog')
  return user
}

describe('CaptureCheckinDialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('should_offer_switching_when_the_device_has_two_cameras', async () => {
    stubCamera({ cameras: 2 })
    stubApi()
    renderWithProviders(<CaptureCheckinDialog />)
    await open()

    expect(
      await screen.findByRole('button', { name: /тыловую камеру/i }),
    ).toBeInTheDocument()
  })

  // Кнопка, которая ничего не меняет, — обещание, которого устройство не сдержит.
  it('should_hide_switching_when_there_is_only_one_camera', async () => {
    stubCamera({ cameras: 1 })
    stubApi()
    renderWithProviders(<CaptureCheckinDialog />)
    await open()

    await screen.findByRole('button', { name: /снять и отметить/i })
    expect(
      screen.queryByRole('button', { name: /камеру/i }),
    ).not.toBeInTheDocument()
  })

  it('should_ask_the_other_side_after_switching', async () => {
    const { getUserMedia } = stubCamera({ cameras: 2 })
    stubApi()
    renderWithProviders(<CaptureCheckinDialog />)
    const user = await open()

    await user.click(
      await screen.findByRole('button', { name: /тыловую камеру/i }),
    )

    await waitFor(() => {
      const constraints = getUserMedia.mock.calls.at(-1)?.[0]
      expect((constraints?.video as MediaTrackConstraints).facingMode).toBe(
        'environment',
      )
    })
  })

  // Снимающий рабочее место не должен переключать камеру каждое утро.
  it('should_remember_the_chosen_side', async () => {
    const { getUserMedia } = stubCamera({ cameras: 2 })
    stubApi()
    const first = renderWithProviders(<CaptureCheckinDialog />)
    const user = await open()
    await user.click(
      await screen.findByRole('button', { name: /тыловую камеру/i }),
    )
    await waitFor(() =>
      expect(localStorage.getItem('attendance.camera.facing')).toBe(
        'environment',
      ),
    )
    first.unmount()

    renderWithProviders(<CaptureCheckinDialog />)
    await open()

    await waitFor(() => {
      const constraints = getUserMedia.mock.calls.at(-1)?.[0]
      expect((constraints?.video as MediaTrackConstraints).facingMode).toBe(
        'environment',
      )
    })
  })

  // Приватное окно бросает на обращении к localStorage: память о выборе не
  // должна быть важнее самой возможности отметиться.
  it('should_keep_working_when_local_storage_is_unavailable', async () => {
    stubCamera({ cameras: 2 })
    stubApi()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    renderWithProviders(<CaptureCheckinDialog />)
    const user = await open()

    await user.click(
      await screen.findByRole('button', { name: /тыловую камеру/i }),
    )

    expect(
      screen.getByRole('button', { name: /снять и отметить/i }),
    ).toBeInTheDocument()
  })

  it('should_explain_a_denied_camera_instead_of_showing_nothing', async () => {
    stubApi()
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      mediaDevices: {
        getUserMedia: vi.fn(async () => {
          throw Object.assign(new Error('no'), { name: 'NotAllowedError' })
        }),
        enumerateDevices: vi.fn(async () => []),
      },
    })
    renderWithProviders(<CaptureCheckinDialog />)
    await open()

    expect(
      await screen.findByText(/без доступа к камере отметка не работает/i),
    ).toBeInTheDocument()
  })
})
