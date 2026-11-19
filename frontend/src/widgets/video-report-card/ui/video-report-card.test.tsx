import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { VideoReportCard } from './video-report-card'

const report = (over: Record<string, unknown> = {}) => ({
  id: '6f9619ff-8b86-d011-b42d-00c04fc964ff',
  workDate: '2026-11-18',
  // 05:05 UTC — 11:05 по Бишкеку: время на карточке — то же, что в кадре.
  startedAt: '2026-11-18T05:05:00.000Z',
  caseId: 1,
  caseNumber: 'А-12/2026',
  caseClosedAt: null,
  region: 'Чуйская область',
  locality: 'Аламедин',
  street: 'Ленина 5',
  latitude: 42.8746,
  longitude: 74.5698,
  accuracyM: 12,
  durationMs: 12_000,
  sizeBytes: 1_000_000,
  mediaDeletedAt: null,
  ...over,
})

function stubDay(reports: unknown[], target = 5): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = new URL(String(url), 'http://localhost').pathname
      const body = path.endsWith('/video-reports/me')
        ? { day: '2026-11-18', target, reports }
        : []
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
}

describe('VideoReportCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_count_todays_trips_against_the_target', async () => {
    stubDay([report(), report({ id: 'b', caseNumber: 'Б-7' })])
    renderWithProviders(<VideoReportCard />)

    expect(await screen.findByText('Выезды сегодня: 2 из 5')).toBeInTheDocument()
    expect(screen.getByText(/Дело № А-12\/2026/)).toBeInTheDocument()
    expect(screen.getAllByText('Чуйская область, Аламедин, Ленина 5')).toHaveLength(2)
    expect(screen.getAllByText(/11:05/)).toHaveLength(2)
    expect(screen.getByRole('button', { name: /Записать выезд/ })).toBeInTheDocument()
  })

  it('should_invite_to_record_when_the_day_is_empty', async () => {
    stubDay([])
    renderWithProviders(<VideoReportCard />)

    expect(await screen.findByText('Выезды сегодня: 0 из 5')).toBeInTheDocument()
    expect(screen.getByText(/На каждом выезде снимите видео/)).toBeInTheDocument()
  })

  it('should_say_when_the_target_is_reached', async () => {
    stubDay([report(), report({ id: 'b' })], 2)
    renderWithProviders(<VideoReportCard />)

    expect(await screen.findByText(/Цель на сегодня выполнена/)).toBeInTheDocument()
  })

  // Постер — сразу, плеер — только по нажатию: заранее он тянул бы видео,
  // которое никто не смотрел.
  it('should_show_the_poster_until_play_is_pressed', async () => {
    stubDay([report()])
    const user = userEvent.setup()
    const { container } = renderWithProviders(<VideoReportCard />)

    const play = await screen.findByRole('button', { name: 'Смотреть видео по делу № А-12/2026' })
    const poster = container.querySelector('img')
    expect(poster).toHaveAttribute('src', expect.stringContaining('/video-reports/me/6f9619ff-8b86-d011-b42d-00c04fc964ff/poster'))
    expect(poster).toHaveAttribute('loading', 'lazy')
    expect(container.querySelector('video')).toBeNull()

    await user.click(play)

    expect(screen.queryByRole('button', { name: 'Смотреть видео по делу № А-12/2026' })).not.toBeInTheDocument()
  })

  it('should_mark_a_deleted_video', async () => {
    stubDay([report({ mediaDeletedAt: '2026-11-20T10:00:00.000Z', caseClosedAt: '2026-11-19T10:00:00.000Z' })])
    renderWithProviders(<VideoReportCard />)

    expect(await screen.findByText('Видео удалено 20.11.2026')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Смотреть видео/ })).not.toBeInTheDocument()
  })

  it('should_surface_a_failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'Нет доступа' }), { status: 403 })),
    )
    renderWithProviders(<VideoReportCard />)

    expect(await screen.findByText('Нет доступа')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
  })
})
