import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import type { Account, DirectoryEntry } from '@/entities/account'
import type { OrgPersonCard } from '@/entities/org'
import { ApiError } from '@/shared/api'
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

const orgCard: OrgPersonCard = {
  id: 1,
  fullName: 'Иванов Иван Иванович',
  position: 'Специалист',
  pssiName: 'Центральный аппарат',
  username: null,
  birthDate: '1990-06-15',
  secondedTo: 'ПССИ Ош',
  hasAvatar: false,
  updatedAt: '2026-08-01T00:00:00.000Z',
  units: [],
}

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

  // Карточка из оргструктуры: должность, подразделение, место командировки и
  // блоки видны всем — их и так показывает оргструктура. Контактов нет.
  it('should_show_the_org_facts_of_a_colleague_without_accounts_view', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        source="org"
        account={orgCard}
        orgUnits={['Отдел кадров', 'Приёмная']}
        open
        onOpenChange={() => {}}
      />,
    )

    expect(await screen.findByText('Специалист')).toBeInTheDocument()
    expect(screen.getByText('Должность')).toBeInTheDocument()
    expect(screen.getByText('Центральный аппарат')).toBeInTheDocument()
    expect(screen.getByText('Откомандирован в')).toBeInTheDocument()
    expect(screen.getByText('ПССИ Ош')).toBeInTheDocument()
    expect(screen.getByText('Блоки оргструктуры')).toBeInTheDocument()
    expect(screen.getByText('Отдел кадров, Приёмная')).toBeInTheDocument()
    expect(screen.getByText('Сотрудник скрыл свой логин')).toBeInTheDocument()
    for (const label of ['Телефон', 'Telegram', 'Пароль для входа', 'Кабинет']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
  })

  // Человек ПССИ ни в одном блоке не стоит: прочерк, как в соседних строках.
  it('should_show_a_dash_when_the_person_is_in_no_block', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        source="org"
        account={{ ...orgCard, secondedTo: null }}
        orgUnits={[]}
        open
        onOpenChange={() => {}}
      />,
    )

    const label = await screen.findByText('Блоки оргструктуры')
    expect(label.nextElementSibling).toHaveTextContent('—')
    expect(screen.queryByText('Откомандирован в')).not.toBeInTheDocument()
  })

  // Лента и календарь блоков не передают — строки нет.
  it('should_not_mention_blocks_when_none_were_passed', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog account={directoryEntry} open onOpenChange={() => {}} />,
    )

    await screen.findByText('Иванов Иван Иванович')
    expect(screen.queryByText('Блоки оргструктуры')).not.toBeInTheDocument()
  })

  it('should_show_the_blocks_in_the_full_card_too', async () => {
    stubSession(['accounts.view'])
    renderWithProviders(
      <AccountDetailsDialog
        source="org"
        account={fullAccount}
        orgUnits={['Отдел кадров']}
        open
        onOpenChange={() => {}}
      />,
    )

    expect(await screen.findByText('+996509311322')).toBeInTheDocument()
    expect(screen.getByText('Блоки оргструктуры')).toBeInTheDocument()
    expect(screen.getByText('Отдел кадров')).toBeInTheDocument()
  })

  // Окно открывается раньше, чем пришла карточка: сначала спиннер, а отказ
  // сервера показывается его же словами.
  it('should_show_a_spinner_while_the_card_is_loading', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog account={null} loading open onOpenChange={() => {}} />,
    )

    expect(await screen.findByRole('status', { name: 'Загружаю…' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Пользователь' })).toBeInTheDocument()
  })

  it('should_show_the_error_of_the_card_request', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={null}
        loading
        error={
          new ApiError('Request failed with status 404', 404, {
            message: 'Сотрудник не найден или уволен',
          })
        }
        open
        onOpenChange={() => {}}
      />,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Сотрудник не найден или уволен',
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  // Обрыв связи — своими словами, а не английское «Failed to fetch».
  it('should_explain_a_lost_connection_in_the_interface_language', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={null}
        error={new TypeError('Failed to fetch')}
        open
        onOpenChange={() => {}}
      />,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Связь прервалась. Проверьте интернет и попробуйте снова.',
    )
    expect(screen.queryByText('Failed to fetch')).not.toBeInTheDocument()
  })

  // Форму выбирает вызывающий: появись в справочнике должность, календарь и
  // лента дней рождения не должны начать рисовать строки оргструктуры.
  it('should_keep_the_directory_form_even_if_the_entry_gains_a_position', async () => {
    stubSession([])
    renderWithProviders(
      <AccountDetailsDialog
        account={{ ...directoryEntry, position: 'Специалист' } as DirectoryEntry}
        open
        onOpenChange={() => {}}
      />,
    )

    await screen.findByText('Иванов Иван Иванович')
    for (const label of ['Должность', 'Название ПССИ', 'Блоки оргструктуры']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
  })
})
