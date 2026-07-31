import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { CENTRAL_OFFICE_PSSI_NAME } from '@/shared/lib'
import type { Account } from '@/entities/account'
import type { FundSetting } from '@/entities/fund'
import { FundSettingsEditor } from './fund-settings-editor'

function account(id: number, pssiName: string, isActive = true): Account {
  return {
    id,
    username: `user${id}`,
    fullName: `Сотрудник ${id}`,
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
  options = [],
  settings = [],
  settingsStatus = 200,
}: {
  accounts?: Account[]
  options?: { id: number; category: string; value: string }[]
  settings?: FundSetting[]
  settingsStatus?: number
} = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/fund/settings')) {
        return Promise.resolve(
          settingsStatus === 200
            ? jsonResponse(settings)
            : jsonResponse({ message: 'boom' }, settingsStatus),
        )
      }
      if (url.includes('/config-options')) {
        return Promise.resolve(jsonResponse(options))
      }
      return Promise.resolve(jsonResponse(accounts))
    }),
  )
}

describe('FundSettingsEditor', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should show an explicit error instead of an empty editor', async () => {
    stubApi({ settingsStatus: 500 })
    renderWithProviders(<FundSettingsEditor />)

    expect(
      await screen.findByText('Не удалось загрузить настройки сбора.'),
    ).toBeInTheDocument()
  })

  // Главное: справочник расходится с реальными данными, поэтому список
  // подразделений строится из фактических pssiName сотрудников тоже.
  it('should list units that exist on accounts but not in the picklist', async () => {
    stubApi({
      accounts: [account(1, 'ПССИ Ош'), account(2, CENTRAL_OFFICE_PSSI_NAME)],
      options: [
        { id: 1, category: 'subdivision', value: CENTRAL_OFFICE_PSSI_NAME },
      ],
    })
    renderWithProviders(<FundSettingsEditor />)

    expect(await screen.findByText('ПССИ Ош')).toBeInTheDocument()
    expect(screen.getByText(CENTRAL_OFFICE_PSSI_NAME)).toBeInTheDocument()
  })

  it('should list picklist units that nobody belongs to yet', async () => {
    stubApi({
      accounts: [account(1, CENTRAL_OFFICE_PSSI_NAME)],
      options: [{ id: 1, category: 'subdivision', value: 'ПССИ Нарын' }],
    })
    renderWithProviders(<FundSettingsEditor />)

    expect(await screen.findByText('ПССИ Нарын')).toBeInTheDocument()
  })

  it('should ignore units of deactivated accounts', async () => {
    stubApi({
      accounts: [
        account(1, CENTRAL_OFFICE_PSSI_NAME),
        account(2, 'ПССИ Уволенных', false),
      ],
    })
    renderWithProviders(<FundSettingsEditor />)

    await screen.findByText(CENTRAL_OFFICE_PSSI_NAME)

    expect(screen.queryByText('ПССИ Уволенных')).not.toBeInTheDocument()
  })

  it('should mark a unit without settings as not configured', async () => {
    stubApi({ accounts: [account(1, CENTRAL_OFFICE_PSSI_NAME)] })
    renderWithProviders(<FundSettingsEditor />)

    expect(
      await screen.findByText(/Сбор не настроен/),
    ).toBeInTheDocument()
  })

  it('should show the QR state for a configured unit', async () => {
    stubApi({
      accounts: [account(1, CENTRAL_OFFICE_PSSI_NAME)],
      settings: [
        { pssiName: CENTRAL_OFFICE_PSSI_NAME, amount: 500, hasQr: false },
      ],
    })
    renderWithProviders(<FundSettingsEditor />)

    expect(await screen.findByText('QR не загружен')).toBeInTheDocument()
    expect(screen.queryByText(/Сбор не настроен/)).not.toBeInTheDocument()
  })
})
