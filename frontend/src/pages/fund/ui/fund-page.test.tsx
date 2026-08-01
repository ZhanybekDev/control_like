import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account } from '@/entities/account'
import type { FundContribution, FundSetting } from '@/entities/fund'
import { FundPage } from './fund-page'

function account(
  id: number,
  fullName: string,
  pssiName = CENTRAL_OFFICE_PSSI_NAME,
  isActive = true,
): Account {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName,
    position: null,
    pin: null,
    birthDate: null,
    telegramUsername: null,
    phone: '+996700000000',
    isActive,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: '',
    updatedAt: '',
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi({
  accounts = [],
  me,
  settings = [],
  contributions = [],
  contributionsStatus = 200,
}: {
  accounts?: Account[]
  me: Account | null
  settings?: FundSetting[]
  contributions?: FundContribution[]
  contributionsStatus?: number
}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/fund/contributions')) {
        return Promise.resolve(
          contributionsStatus === 200
            ? jsonResponse(contributions)
            : jsonResponse({ message: 'boom' }, contributionsStatus),
        )
      }
      // Сервер для логина без привязанного профиля отвечает 403 и на
      // настройки, и на взносы (callerPssiName бросает ForbiddenException).
      // Стаб обязан это повторять, иначе тест подтверждает несуществующее
      // поведение — ровно этим C1 и был пропущен.
      if (me === null && url.includes('/fund/')) {
        return Promise.resolve(jsonResponse({ message: 'forbidden' }, 403))
      }
      if (url.includes('/fund/settings'))
        return Promise.resolve(jsonResponse(settings))
      if (url.includes('/accounts/me')) return Promise.resolve(jsonResponse(me))
      return Promise.resolve(jsonResponse(accounts))
    }),
  )
}

const ME = account(1, 'Смотрящий Сергей')
const SETTINGS: FundSetting[] = [
  { pssiName: CENTRAL_OFFICE_PSSI_NAME, amount: 500, hasQr: true },
]

describe('FundPage', () => {
  // Период берётся из системных часов — замораживаем, чтобы тесты не зависели
  // от календарной даты прогона.
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-08-05T09:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('should show an explicit error instead of empty lists', async () => {
    stubApi({ me: ME, settings: SETTINGS, contributionsStatus: 500 })
    renderWithProviders(<FundPage />)

    expect(
      await screen.findByText('Не удалось загрузить данные сбора.'),
    ).toBeInTheDocument()
  })

  // Ключевой кейс: сервер отвечает 403 на взносы и настройки, потому что у
  // логина нет подразделения. Это не сбой загрузки, и пользователь должен
  // получить объяснение, а не «не удалось загрузить».
  it('should explain itself when the login has no linked profile', async () => {
    stubApi({ me: null, settings: SETTINGS })
    renderWithProviders(<FundPage />)

    expect(await screen.findByText(/ПССИ неизвестно/)).toBeInTheDocument()
    expect(
      screen.queryByText('Не удалось загрузить данные сбора.'),
    ).not.toBeInTheDocument()
  })

  it('should report a real data failure separately from a missing profile', async () => {
    stubApi({ me: ME, settings: SETTINGS, contributionsStatus: 500 })
    renderWithProviders(<FundPage />)

    expect(
      await screen.findByText('Не удалось загрузить данные сбора.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/ПССИ неизвестно/)).not.toBeInTheDocument()
  })

  it('should say so when the unit has no configured collection', async () => {
    stubApi({ me: ME, settings: [] })
    renderWithProviders(<FundPage />)

    expect(
      await screen.findByText(/сбор для вашего подразделения ещё не настроен/i),
    ).toBeInTheDocument()
  })

  it('should split colleagues into paid and unpaid', async () => {
    stubApi({
      accounts: [ME, account(2, 'Заплатил Пётр'), account(3, 'Должник Дмитрий')],
      me: ME,
      settings: SETTINGS,
      contributions: [
        {
          id: 10,
          accountId: 2,
          paidAt: '2026-08-01T09:00:00Z',
          hasReceipt: true,
        },
      ],
    })
    renderWithProviders(<FundPage />)

    expect(await screen.findByText('Заплатил Пётр')).toBeInTheDocument()
    expect(screen.getByText('Должник Дмитрий')).toBeInTheDocument()
    // Один скинулся, двое (включая смотрящего) — нет.
    expect(screen.getByText('Скинулись').parentElement).toHaveTextContent('1')
  })

  // Сбор замкнут на ПССИ так же, как календарь.
  it('should list only colleagues from the same unit', async () => {
    stubApi({
      accounts: [ME, account(2, 'Ошский Октябрь', 'ПССИ Ош')],
      me: ME,
      settings: SETTINGS,
    })
    renderWithProviders(<FundPage />)

    expect(await screen.findByText('Смотрящий Сергей')).toBeInTheDocument()
    expect(screen.queryByText('Ошский Октябрь')).not.toBeInTheDocument()
  })

  it('should exclude deactivated colleagues', async () => {
    stubApi({
      accounts: [
        ME,
        account(2, 'Уволенный Ульян', CENTRAL_OFFICE_PSSI_NAME, false),
      ],
      me: ME,
      settings: SETTINGS,
    })
    renderWithProviders(<FundPage />)

    await screen.findByText('Смотрящий Сергей')

    expect(screen.queryByText('Уволенный Ульян')).not.toBeInTheDocument()
  })

  it('should show the amount for the unit', async () => {
    stubApi({ accounts: [ME], me: ME, settings: SETTINGS })
    renderWithProviders(<FundPage />)

    expect(await screen.findByText(/500 сом с человека/)).toBeInTheDocument()
  })
})
