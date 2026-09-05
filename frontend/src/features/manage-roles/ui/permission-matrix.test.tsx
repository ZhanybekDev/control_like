import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Role } from '@/entities/role'
import { PermissionMatrix } from './permission-matrix'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const SECTIONS = [
  {
    code: 'contracts',
    name: 'Контракты',
    hint: 'Реестр трудовых договоров: сроки, продление, расторжение.',
    extras: [
      {
        code: 'notify',
        name: 'Ручная рассылка',
        hint: 'Разослать предупреждения об истекающих контрактах прямо сейчас.',
      },
    ],
  },
  {
    code: 'fund',
    name: 'Касса',
    hint: 'Сбор на подарки: сумма, QR, взносы и чеки.',
    extras: [],
  },
]

const MAILINGS = [
  {
    code: 'mail.contracts',
    name: 'Договоры: сводка о сроках',
    hint: 'Ежедневное письмо о договорах, у которых истекает срок.',
  },
  {
    code: 'mail.checkin',
    name: 'Напоминание отметить приход',
    hint: 'Утреннее письмо тем, кто ещё не отметился.',
  },
]

const CATALOG = { sections: SECTIONS, mailings: MAILINGS }

const role = (over: Partial<Role> = {}): Role => ({
  id: 2,
  code: 'hr',
  name: 'Кадровик',
  isSystem: false,
  isSuperuser: false,
  isDefault: false,
  writesKpd: true,
  permissions: [],
  memberCount: 1,
  ...over,
})

function stubApi(onSave?: (body: unknown) => void) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === 'PUT') {
        onSave?.(JSON.parse(String(options.body)))
        return jsonResponse(role())
      }
      return jsonResponse(CATALOG)
    }),
  )
}

describe('PermissionMatrix', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_render_a_row_per_section_and_a_block_for_extra_operations', async () => {
    stubApi()
    renderWithProviders(<PermissionMatrix role={role()} />)

    expect(await screen.findByText('Контракты')).toBeInTheDocument()
    expect(screen.getByText('Касса')).toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: 'Контракты: Ручная рассылка' }),
    ).toBeInTheDocument()
  })

  it('should_check_the_boxes_the_role_already_holds', async () => {
    stubApi()
    renderWithProviders(
      <PermissionMatrix
        role={role({ permissions: ['contracts.view', 'contracts.manage'] })}
      />,
    )

    expect(
      await screen.findByRole('checkbox', { name: 'Контракты: просмотр' }),
    ).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Касса: просмотр' }),
    ).not.toBeChecked()
  })

  // Сервер отклонит «изменение» без «просмотра». Ставим парную галочку сами,
  // чтобы человек не упирался в ошибку, которую всё равно исправлять ему.
  it('should_tick_view_automatically_when_manage_is_ticked', async () => {
    stubApi()
    renderWithProviders(<PermissionMatrix role={role()} />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('checkbox', { name: 'Касса: изменение' }),
    )

    expect(screen.getByRole('checkbox', { name: 'Касса: просмотр' })).toBeChecked()
  })

  // Обратная сторона того же правила: снятый просмотр не оставляет висеть
  // изменение, которого сервер всё равно не примет.
  it('should_untick_manage_when_view_is_unticked', async () => {
    stubApi()
    renderWithProviders(
      <PermissionMatrix role={role({ permissions: ['fund.view', 'fund.manage'] })} />,
    )
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('checkbox', { name: 'Касса: просмотр' }),
    )

    expect(
      screen.getByRole('checkbox', { name: 'Касса: изменение' }),
    ).not.toBeChecked()
  })

  it('should_send_the_whole_set_on_save', async () => {
    let sent: unknown
    stubApi((body) => {
      sent = body
    })
    renderWithProviders(<PermissionMatrix role={role()} />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('checkbox', { name: 'Касса: изменение' }),
    )
    await user.click(screen.getByRole('button', { name: /сохранить права/i }))

    await waitFor(() => expect(sent).toBeDefined())
    expect(sent).toEqual({
      permissions: expect.arrayContaining(['fund.manage', 'fund.view']),
    })
  })

  it('should_keep_save_disabled_until_something_actually_changes', async () => {
    stubApi()
    renderWithProviders(<PermissionMatrix role={role()} />)

    expect(
      await screen.findByRole('button', { name: /сохранить права/i }),
    ).toBeDisabled()
  })

  // Права роли с полным доступом не редактируются: снять с неё право означало
  // бы однажды остаться без единого человека, способного его вернуть.
  it('should_explain_instead_of_editing_the_rights_of_a_superuser_role', async () => {
    stubApi()
    renderWithProviders(<PermissionMatrix role={role({ isSuperuser: true })} />)

    expect(await screen.findByText('Полный доступ')).toBeInTheDocument()
    expect(screen.queryByText('Контракты')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', { name: 'Контракты: Ручная рассылка' }),
    ).not.toBeInTheDocument()
  })

  /**
   * А вот рассылки у неё настраиваются.
   *
   * Получать письмо или нет — выбор, а не возможность: администратор получает
   * дни рождения и сбор на подарок прямо сейчас, и отписаться ему должно быть
   * чем. Бэкенд такие галочки принимает — если бы их не рисовали, функция
   * оказалась бы недоступна той самой роли, ради которой её просили.
   */
  it('should_let_a_superuser_role_manage_its_mailings', async () => {
    stubApi()
    renderWithProviders(<PermissionMatrix role={role({ isSuperuser: true })} />)

    expect(
      await screen.findByRole('heading', { name: 'Рассылки' }),
    ).toBeInTheDocument()
    // Рядом с карточкой «Полный доступ», а не вместо неё: права по-прежнему
    // не редактируются.
    expect(screen.getByText('Полный доступ')).toBeInTheDocument()
    expect(
      screen.getByLabelText('Напоминание отметить приход'),
    ).toBeInTheDocument()
  })

  /**
   * Права такой роли синтезирует сервер — в базе их нет, и отправить их обратно
   * нельзя: ответом будет «отдельные права ей не выдаются».
   */
  it('should_send_only_mailing_codes_for_a_superuser_role', async () => {
    let sent: unknown
    stubApi((body) => {
      sent = body
    })
    renderWithProviders(
      <PermissionMatrix
        role={role({
          isSuperuser: true,
          permissions: ['contracts.view', 'contracts.manage', 'mail.contracts'],
        })}
      />,
    )
    const user = userEvent.setup()

    await user.click(
      await screen.findByLabelText('Напоминание отметить приход'),
    )
    await user.click(screen.getByRole('button', { name: /сохранить рассылки/i }))

    await waitFor(() =>
      expect((sent as { permissions: string[] }).permissions.sort()).toEqual([
        'mail.checkin',
        'mail.contracts',
      ]),
    )
  })

  it('should_surface_a_server_refusal_instead_of_failing_silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) =>
        options?.method === 'PUT'
          ? jsonResponse(
              { message: 'Нельзя дать «изменение» без «просмотра»: Касса' },
              400,
            )
          : jsonResponse(CATALOG),
      ),
    )
    renderWithProviders(<PermissionMatrix role={role()} />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('checkbox', { name: 'Касса: просмотр' }),
    )
    await user.click(screen.getByRole('button', { name: /сохранить права/i }))

    expect(
      await screen.findByText(/нельзя дать «изменение» без «просмотра»/i),
    ).toBeInTheDocument()
  })

  /**
   * Рассылки — отдельный блок, а не строка в матрице.
   *
   * Смешать их значило бы повторить то, из-за чего задача и появилась: сводка о
   * договорах уходила по праву вести реестр, и отписать кадровика от письма,
   * оставив ему реестр, было нечем.
   */
  it('should_show_mailings_apart_from_section_rights', async () => {
    stubApi()
    renderWithProviders(<PermissionMatrix role={role()} />)

    expect(
      await screen.findByRole('heading', { name: 'Рассылки' }),
    ).toBeInTheDocument()
    expect(
      screen.getByLabelText('Договоры: сводка о сроках'),
    ).toBeInTheDocument()
    expect(
      screen.getByLabelText('Напоминание отметить приход'),
    ).toBeInTheDocument()
  })

  it('should_send_a_mailing_subscription_together_with_the_rights', async () => {
    let sent: unknown
    stubApi((body) => {
      sent = body
    })
    renderWithProviders(<PermissionMatrix role={role()} />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByLabelText('Напоминание отметить приход'),
    )
    await user.click(screen.getByRole('button', { name: /сохранить/i }))

    await waitFor(() =>
      expect(
        (sent as { permissions: string[] }).permissions,
      ).toContain('mail.checkin'),
    )
  })
})
