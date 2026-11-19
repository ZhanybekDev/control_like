import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import { OrgPeopleSheet } from './org-people-sheet'

const unit = (duties: string | null) => ({
  id: 19, name: 'Отдел кадров', kind: 'unit', positions: [], subdivisions: [], parentId: 13,
  sortOrder: 1, staffQuota: 5, duties, ownCount: 1, holderName: null,
})
const PEOPLE = [
  { accountId: 8, fullName: 'Кубатбеков Мелисбек', position: 'Персоналды башкаруу бөлүмүнүн башчысы', pssiName: 'Центральный аппарат', hasAvatar: false, updatedAt: '2026-11-11T00:00:00Z', byPosition: true, bySubdivision: false, pinned: false },
]
const PERSON_CARD = {
  id: 8, fullName: 'Кубатбеков Мелисбек', position: 'Персоналды башкаруу бөлүмүнүн башчысы',
  pssiName: 'Центральный аппарат', username: null, birthDate: '1985-03-02', secondedTo: null,
  hasAvatar: false, updatedAt: '2026-11-11T00:00:00Z',
  units: [{ id: 19, name: 'Отдел кадров', labelRu: null, labelKy: 'Кадрлар бөлүмү' }],
}
const FULL_ACCOUNT = {
  ...PERSON_CARD, username: 'melis', showsInstagram: false, phone: '+996555123456',
  telegramUsername: 'melis_tg', telegramChatId: '77', cabinetId: null, isActive: true,
  isContractor: false, isSubscribed: true, subscriptionCheckedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
}

let duties: string | null = 'Учёт кадров\nПовышение квалификации'
let permissions: string[] = []
const json = (body: unknown) => new Response(JSON.stringify(body))
const pathOf = (url: unknown): string => new URL(String(url), 'http://localhost').pathname
// Адреса различаются целиком: `/org/people/8` (карточка) и
// `/org/units/19/people` (люди блока) оба содержат «/people».
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = pathOf(url)
  if (init?.method === 'PATCH') {
    duties = (JSON.parse(String(init.body)) as { duties: string | null }).duties
    return json([unit(duties)])
  }
  if (path.endsWith('/auth/me')) return json(sessionFixture({ permissions }))
  if (path.endsWith('/org/units/19/people')) return json(PEOPLE)
  if (path.endsWith('/org/people/8')) return json(PERSON_CARD)
  if (path.endsWith('/accounts/8')) return json(FULL_ACCOUNT)
  if (path.endsWith('/org/units')) return json([unit(duties)])
  return json([])
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  duties = 'Учёт кадров\nПовышение квалификации'
  permissions = []
})

function renderSheet(canCompose: boolean) {
  vi.stubGlobal('fetch', fetchMock)
  return renderWithProviders(
    <ToastProvider>
      <OrgPeopleSheet
        view={{ mode: 'target', target: { kind: 'unit', id: 19 }, title: 'Отдел кадров', editable: true }}
        canAssign={false}
        canCompose={canCompose}
        onClose={() => {}}
      />
    </ToastProvider>,
  )
}

const requested = (suffix: string): boolean =>
  fetchMock.mock.calls.some(([url]) => pathOf(url).endsWith(suffix))

async function openProfile() {
  const user = userEvent.setup()
  renderSheet(false)
  await user.click(
    await screen.findByRole('button', { name: 'Открыть профиль: Кубатбеков Мелисбек' }),
  )
  const card = await screen.findByRole('dialog', { name: 'Кубатбеков Мелисбек' })
  return { user, card }
}

describe('OrgPeopleSheet', () => {
  // Нажали на блок — сверху его функциональные обязанности, ниже люди.
  it('should_show_the_duties_of_the_block_above_its_people', async () => {
    renderSheet(false)

    const section = await screen.findByRole('region', { name: 'Функциональные обязанности' })
    expect(section).toHaveTextContent('Учёт кадров')
    expect(section).toHaveTextContent('Повышение квалификации')
    expect(await screen.findByText('Кубатбеков Мелисбек')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Изменить обязанности' })).not.toBeInTheDocument()
  })

  // Блок открывается модальным окном по центру, а не выезжающей панелью.
  it('should_open_the_block_as_a_centered_modal', async () => {
    renderSheet(false)

    const modal = await screen.findByRole('dialog', { name: 'Отдел кадров' })
    expect(modal).toHaveAttribute('data-slot', 'dialog-content')
  })

  // Обязанности правят прямо в панели блока.
  it('should_edit_the_duties_in_place', async () => {
    const user = userEvent.setup()
    renderSheet(true)

    await user.click(await screen.findByRole('button', { name: 'Изменить обязанности' }))
    const field = screen.getByRole('textbox', { name: 'Функциональные обязанности' })
    await user.clear(field)
    await user.type(field, 'Кадровое делопроизводство')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(duties).toBe('Кадровое делопроизводство'))
    expect(
      await screen.findByRole('region', { name: 'Функциональные обязанности' }),
    ).toHaveTextContent('Кадровое делопроизводство')
  })

  // Сотрудник без прав видит публичную карточку: должность, подразделение и
  // блоки, — а полная карточка у сервера даже не запрашивается.
  it('should_open_the_public_card_of_a_colleague_without_accounts_view', async () => {
    const { card } = await openProfile()

    expect(within(card).getByText('Должность')).toBeInTheDocument()
    expect(within(card).getByText('Персоналды башкаруу бөлүмүнүн башчысы')).toBeInTheDocument()
    expect(within(card).getByText('Название ПССИ')).toBeInTheDocument()
    expect(within(card).getByText('Центральный аппарат')).toBeInTheDocument()
    expect(within(card).getByText('Блоки оргструктуры')).toBeInTheDocument()
    expect(within(card).getByText('Отдел кадров')).toBeInTheDocument()
    expect(within(card).queryByText('Телефон')).not.toBeInTheDocument()
    expect(requested('/org/people/8')).toBe(true)
    expect(requested('/accounts/8')).toBe(false)
  })

  // Карточка открыта поверх окна блока: Escape закрывает только её.
  it('should_close_only_the_card_on_escape', async () => {
    const { user } = await openProfile()

    await user.keyboard('{Escape}')

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Кубатбеков Мелисбек' })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('dialog', { name: 'Отдел кадров' })).toBeInTheDocument()
  })

  // Окно закрывается флагом, id остаётся — но каждое новое открытие
  // перечитывает карточку: состав блоков мог смениться.
  it('should_reload_the_card_on_every_opening', async () => {
    const { user } = await openProfile()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Кубатбеков Мелисбек' })).not.toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: 'Открыть профиль: Кубатбеков Мелисбек' }))

    expect(await screen.findByRole('dialog', { name: 'Кубатбеков Мелисбек' })).toBeInTheDocument()
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([url]) => pathOf(url).endsWith('/org/people/8')),
      ).toHaveLength(2),
    )
  })

  // С правом просмотра — полная карточка с контактами и блоками, но без
  // служебной части: она по `accounts.manage`.
  it('should_open_the_full_card_with_accounts_view', async () => {
    permissions = ['accounts.view']
    const { card } = await openProfile()

    expect(await within(card).findByText('+996555123456')).toBeInTheDocument()
    expect(within(card).getByText('@melis_tg')).toBeInTheDocument()
    expect(within(card).getByText('Блоки оргструктуры')).toBeInTheDocument()
    expect(within(card).getByText('Отдел кадров')).toBeInTheDocument()
    expect(within(card).queryByText('Пароль для входа')).not.toBeInTheDocument()
    expect(requested('/accounts/8')).toBe(true)
  })

  it('should_show_the_service_part_to_someone_who_manages_accounts', async () => {
    permissions = ['accounts.view', 'accounts.manage']
    const { card } = await openProfile()

    expect(await within(card).findByText('Пароль для входа')).toBeInTheDocument()
    expect(within(card).getByText('+996555123456')).toBeInTheDocument()
  })
})
