import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import type { Account, DirectoryEntry } from '@/entities/account'
import { AccountDetailsDialog } from './account-details-dialog'

const cabinets = [{ id: 3, number: '12', name: 'Бухгалтерия', memberCount: 1 }]

function stubSession(permissions: string[]): void {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      // Строка «Кабинет» подписывает кабинет по справочнику кабинетов.
      String(url).includes('/cabinets') ? json(cabinets) : json(sessionFixture({ permissions })),
    ),
  )
}

const directoryEntry: DirectoryEntry = {
  id: 1,
  fullName: 'Иванов Иван Иванович',
  username: 'ivan_insta',
  pssiName: 'Центральный аппарат',
  secondedTo: null,
  birthDate: '1990-06-15',
  isActive: true,
  hasAvatar: false,
  updatedAt: '2026-08-01T00:00:00.000Z',
}

const fullAccount: Account = {
  ...directoryEntry,
  position: 'Специалист',
  phone: '+996509311322',
  telegramUsername: 'ivan_tg',
  telegramChatId: '900',
  isSubscribed: true,
  subscriptionCheckedAt: '2026-08-01T00:00:00.000Z',
  createdAt: '2026-06-01T00:00:00.000Z',
} as Account

describe('AccountDetailsDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Сотруднику о коллеге положены имя, фото, день рождения и Instagram.
  it('should_show_only_the_public_facts_without_accounts_view', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={directoryEntry}
        open
        onOpenChange={() => {}}
      />,
    )

    expect(await screen.findByText('Иванов Иван Иванович')).toBeInTheDocument()
    expect(screen.getByText('15.06.1990')).toBeInTheDocument()
    expect(screen.getAllByText(/ivan_insta/).length).toBeGreaterThan(0)
  })

  // Номер коллеги — это его логин, а пароль у многих ещё общий: контакты
  // сотруднику без права просмотра не положены.
  it('should_never_show_the_phone_or_telegram_to_a_colleague', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={directoryEntry}
        open
        onOpenChange={() => {}}
      />,
    )

    await screen.findByText('Иванов Иван Иванович')
    for (const label of ['Телефон', 'Telegram', 'Должность', 'Подписка']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
  })

  it('should_not_promise_full_information_to_a_colleague', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={directoryEntry}
        open
        onOpenChange={() => {}}
      />,
    )

    await screen.findByText('Иванов Иван Иванович')
    expect(
      screen.queryByText(/Полная информация о пользователе/),
    ).not.toBeInTheDocument()
  })

  // Право просмотра даёт контакты — по ним коллегу и ищут.
  it('should_show_the_contacts_to_someone_with_accounts_view', async () => {
    stubSession(['accounts.view'])
    renderWithProviders(
      <AccountDetailsDialog account={fullAccount} open onOpenChange={() => {}} />,
    )

    expect(await screen.findByText('+996509311322')).toBeInTheDocument()
    expect(screen.getByText('Должность')).toBeInTheDocument()
  })

  /**
   * Служебная часть карточки отделена вторым правом: просмотр есть и у
   * заместителя директора, управление — только у администратора.
   */
  it('should_hide_the_service_fields_without_accounts_manage', async () => {
    stubSession(['accounts.view'])
    renderWithProviders(
      <AccountDetailsDialog account={fullAccount} open onOpenChange={() => {}} />,
    )

    await screen.findByText('+996509311322')
    expect(screen.queryByText('Пароль для входа')).not.toBeInTheDocument()
    expect(screen.queryByText('Статус')).not.toBeInTheDocument()
    expect(screen.queryByText('Подписка')).not.toBeInTheDocument()
    expect(screen.queryByText('Добавлен')).not.toBeInTheDocument()
    expect(screen.queryByText('Обновлён')).not.toBeInTheDocument()
  })

  it('should_show_the_service_fields_to_someone_who_manages_accounts', async () => {
    stubSession(['accounts.view', 'accounts.manage'])
    renderWithProviders(
      <AccountDetailsDialog account={fullAccount} open onOpenChange={() => {}} />,
    )

    expect(await screen.findByText('Добавлен')).toBeInTheDocument()
    expect(screen.getByText('Пароль для входа')).toBeInTheDocument()
    expect(screen.queryByText('ПИН')).not.toBeInTheDocument()
  })

  /**
   * Скрытый Instagram — выбор самого сотрудника, и коллеге он не приходит вовсе:
   * сервер отдаёт `null`. Прятать логин только в разметке было бы обманом —
   * данные всё равно лежали бы в браузере.
   *
   * Пометка вместо прочерка не случайна: прочерк читался бы как «у человека нет
   * Instagram», а он есть, просто не показан.
   */
  it('should_explain_a_hidden_instagram_instead_of_a_dash', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={{ ...directoryEntry, username: null }}
        open
        onOpenChange={() => {}}
      />,
    )

    expect(
      await screen.findByText('Сотрудник скрыл свой логин'),
    ).toBeInTheDocument()
    // Заголовок обычно «@логин» — у скрытого его заменяет имя.
    expect(
      screen.getByRole('heading', { name: 'Иванов Иван Иванович' }),
    ).toBeInTheDocument()
  })

  // Администратору логин виден всегда: по нему заводится вход. Но знать, что
  // коллегам его не показывают, тоже нужно.
  it('should_still_show_a_hidden_login_to_an_admin_with_a_note', async () => {
    stubSession(['accounts.view', 'accounts.manage'])
    renderWithProviders(
      <AccountDetailsDialog
        account={{ ...fullAccount, showsInstagram: false }}
        open
        onOpenChange={() => {}}
      />,
    )

    // Логин встречается дважды — в заголовке и в строке «Instagram»; берём
    // строку, потому что пометка живёт рядом с ней.
    expect(await screen.findByText('скрыт от коллег')).toBeInTheDocument()
    expect(screen.getAllByText(/@ivan_insta/).length).toBeGreaterThan(0)
  })

  // Право есть, но пришла справочная запись — из ленты дней рождения. Показывать
  // «полную информацию» не из чего, и падать тоже нельзя.
  it('should_fall_back_to_the_short_form_when_only_directory_data_arrived', async () => {
    stubSession(['accounts.view'])
    renderWithProviders(
      <AccountDetailsDialog
        account={directoryEntry}
        open
        onOpenChange={() => {}}
      />,
    )

    expect(await screen.findByText('Иванов Иван Иванович')).toBeInTheDocument()
    expect(screen.queryByText('Телефон')).not.toBeInTheDocument()
  })
})
