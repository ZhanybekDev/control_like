import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { RolesPage } from './roles-page'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ROLES = [
  {
    id: 1,
    code: 'admin',
    name: 'Администратор',
    isSystem: true,
    isSuperuser: true,
    isDefault: false,
    permissions: [],
    memberCount: 3,
  },
  {
    id: 2,
    code: 'hr',
    name: 'Кадровик',
    isSystem: false,
    isSuperuser: false,
    isDefault: false,
    permissions: ['contracts.view', 'contracts.manage'],
    memberCount: 1,
  },
  {
    id: 3,
    code: 'buhgalter',
    name: 'Бухгалтер',
    isSystem: false,
    isSuperuser: false,
    isDefault: false,
    permissions: [],
    memberCount: 0,
  },
]

const CATALOG = {
  sections: [
    {
      code: 'contracts',
      name: 'Контракты',
      hint: 'Реестр трудовых договоров: сроки, продление, расторжение.',
      extras: [],
    },
  ],
  mailings: [
    {
      code: 'mail.contracts',
      name: 'Договоры: сводка о сроках',
      hint: 'Ежедневное письмо о договорах, у которых истекает срок.',
      audience: 'responsible' as const,
    },
  ],
}

function stubApi(
  permissions: string[],
  onRequest?: (url: string, options?: RequestInit) => void,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      const path = String(url)
      onRequest?.(path, options)
      if (path.endsWith('/auth/me')) {
        return jsonResponse(sessionFixture({ permissions }))
      }
      if (path.endsWith('/roles/permissions')) return jsonResponse(CATALOG)
      if (options?.method === 'DELETE') return new Response(null, { status: 204 })
      return jsonResponse(ROLES)
    }),
  )
}

describe('RolesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_list_every_role_with_its_code_and_headcount', async () => {
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)

    expect(await screen.findByText('Кадровик')).toBeInTheDocument()
    expect(screen.getByText('Бухгалтер')).toBeInTheDocument()
    expect(screen.getByText('buhgalter')).toBeInTheDocument()
  })

  it('should_mark_a_system_role_so_nobody_hunts_for_the_delete_button', async () => {
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)

    expect(await screen.findByText('системная')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Удалить роль Администратор' }),
    ).not.toBeInTheDocument()
  })

  // Название роли — подпись в интерфейсе, и правится она у любой роли, включая
  // системную. Код при этом остаётся прежним: на него ссылается user.role.
  it('should_rename_a_role_without_touching_its_code', async () => {
    const user = userEvent.setup()
    let patched: { path: string; body: unknown } | undefined
    stubApi(['roles.view', 'roles.manage'], (path, options) => {
      if (options?.method === 'PATCH') {
        patched = { path, body: JSON.parse(String(options.body)) }
      }
    })
    renderWithProviders(<RolesPage />)

    await user.click(
      await screen.findByRole('button', { name: 'Переименовать роль Кадровик' }),
    )

    const field = await screen.findByLabelText('Название')
    await user.clear(field)
    await user.type(field, 'Специалист по кадрам')

    // Код показан, но правке не поддаётся — иначе смена роли у каждого логина
    // превратилась бы в миграцию данных по нажатию кнопки.
    expect(screen.getByLabelText('Код латиницей')).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(patched).toBeDefined())
    expect(patched?.path).toContain('/roles/2')
    expect(patched?.body).toEqual({ name: 'Специалист по кадрам' })
  })

  // Кнопка «Сохранить» при неизменённом названии не должна слать запрос:
  // пустая правка засоряла бы историю и мигала бы списком без причины.
  it('should_keep_save_disabled_until_the_name_actually_changes', async () => {
    const user = userEvent.setup()
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)

    await user.click(
      await screen.findByRole('button', { name: 'Переименовать роль Кадровик' }),
    )

    expect(
      await screen.findByRole('button', { name: 'Сохранить' }),
    ).toBeDisabled()
  })

  // Сервер откажет удалить роль, на которой сидят люди. Кнопку не показываем,
  // чтобы не звать на заведомый отказ.
  it('should_offer_deletion_only_for_an_empty_non_system_role', async () => {
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)

    expect(
      await screen.findByRole('button', { name: 'Удалить роль Бухгалтер' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Удалить роль Кадровик' }),
    ).not.toBeInTheDocument()
  })

  // Удаление необратимо, поэтому спрашиваем — как и остальные удаления в проекте.
  it('should_delete_a_role_only_after_the_confirmation_is_accepted', async () => {
    const requests: string[] = []
    stubApi(['roles.view', 'roles.manage'], (url, options) => {
      if (options?.method === 'DELETE') requests.push(url)
    })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderWithProviders(<RolesPage />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: 'Удалить роль Бухгалтер' }),
    )
    expect(confirmSpy).toHaveBeenCalled()
    expect(requests).toHaveLength(0)

    confirmSpy.mockReturnValue(true)
    await user.click(
      screen.getByRole('button', { name: 'Удалить роль Бухгалтер' }),
    )
    await waitFor(() => expect(requests).toHaveLength(1))
    confirmSpy.mockRestore()
  })

  it('should_show_the_matrix_of_the_role_that_is_selected', async () => {
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)

    // Первая роль выбирается сама: пустая правая колонка выглядела бы поломкой.
    expect(
      await screen.findByText('Права роли «Администратор»'),
    ).toBeInTheDocument()

    await userEvent.setup().click(screen.getByText('Кадровик'))

    expect(
      await screen.findByText('Права роли «Кадровик»'),
    ).toBeInTheDocument()
  })

  // Форма живёт в модалке: список ролей читают часто, а заводят новую редко.
  it('should_keep_the_new_role_form_behind_the_dialog', async () => {
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)

    expect(await screen.findByText('Кадровик')).toBeInTheDocument()
    expect(screen.queryByLabelText('Название')).not.toBeInTheDocument()

    await userEvent.setup().click(
      screen.getByRole('button', { name: /создать роль/i }),
    )

    expect(await screen.findByLabelText('Название')).toBeInTheDocument()
  })

  it('should_create_a_role_with_a_transliterated_code', async () => {
    let created: unknown
    stubApi(['roles.view', 'roles.manage'], (_url, options) => {
      if (options?.method === 'POST') created = JSON.parse(String(options.body))
    })
    renderWithProviders(<RolesPage />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /создать роль/i }),
    )
    await user.type(await screen.findByLabelText('Название'), 'Главный бухгалтер')
    // Кнопка в модалке — вторая с тем же именем: первая открыла её.
    const submit = screen
      .getAllByRole('button', { name: /создать роль/i })
      .at(-1)
    await user.click(submit as HTMLElement)

    await waitFor(() => expect(created).toBeDefined())
    expect(created).toEqual({
      name: 'Главный бухгалтер',
      code: 'glavnyy_buhgalter',
      // КПД сдают почти все, и переключатель в форме включён по умолчанию:
      // роль, заведённая без раздумий, ведёт себя как прежние.
      writesKpd: true,
    })
  })

  // Черновик не переживает закрытие: вернувшись, человек ожидает пустую форму.
  it('should_clear_the_draft_when_the_dialog_is_closed', async () => {
    stubApi(['roles.view', 'roles.manage'])
    renderWithProviders(<RolesPage />)
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: /создать роль/i }),
    )
    await user.type(await screen.findByLabelText('Название'), 'Черновик')
    await user.click(screen.getByRole('button', { name: /отмена/i }))

    await user.click(screen.getByRole('button', { name: /создать роль/i }))
    expect(await screen.findByLabelText('Название')).toHaveValue('')
  })

  // Право на чтение открывает страницу, право на изменение — органы управления.
  // Прятать их — удобство: сервер откажет независимо от того, что показал фронт.
  it('should_hide_the_editing_controls_without_roles_manage', async () => {
    stubApi(['roles.view'])
    renderWithProviders(<RolesPage />)

    expect(await screen.findByText('Кадровик')).toBeInTheDocument()
    // Кнопки, открывающей модалку, у наблюдателя нет вовсе.
    expect(
      screen.queryByRole('button', { name: /создать роль/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/нужно право «Роли и доступы: изменение»/i),
    ).toBeInTheDocument()
  })
})
