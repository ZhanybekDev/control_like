import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Mailing, MailingRow, MailingTemplate } from '@/entities/mailing'
import { MailingsPage } from './mailings-page'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

const template = (over: Partial<MailingTemplate> = {}): MailingTemplate => ({
  code: 'mail.checkin',
  mailing: 'mail.checkin',
  name: 'Напоминание отметить приход',
  hint: 'Уходит утром тем, кто ещё не отметился.',
  body: 'Доброе утро. Отметьте приход.',
  defaultBody: 'Доброе утро. Отметьте приход.',
  custom: false,
  placeholders: [],
  ...over,
})

const custom = (over: Partial<Mailing> = {}): Mailing => ({
  id: 1,
  title: 'Собрание',
  body: 'Завтра в 10:00 собрание',
  audienceKind: 'all',
  roleCodes: [],
  subdivisions: [],
  status: 'draft',
  scheduledAt: null,
  sentAt: null,
  audienceCount: 0,
  reachableCount: 0,
  sentCount: 0,
  failedCount: 0,
  createdAt: '2026-08-27T06:00:00.000Z',
  ...over,
})

const builtinRow = (over: Partial<MailingRow> = {}): MailingRow => ({
  id: 'mail.checkin',
  kind: 'builtin',
  name: 'Напоминание отметить приход',
  hint: 'Уходит утром тем, кто ещё не отметился.',
  texts: [template()],
  schedule: null,
  trigger: 'shift-schedule',
  custom: null,
  ...over,
})

const customRow = (mailing: Mailing = custom()): MailingRow => ({
  id: `custom:${mailing.id}`,
  kind: 'custom',
  name: mailing.title,
  hint: 'Своя рассылка: текст, получателей и время задаёте вы.',
  texts: [],
  schedule: null,
  trigger: mailing.scheduledAt === null ? 'manual' : 'time',
  custom: mailing,
})

/** Встроенная рассылка со своим часом отправки — на ней проверяется время. */
const scheduledRow = (over: Partial<MailingRow> = {}): MailingRow =>
  builtinRow({
    id: 'mail.fund',
    name: 'Сбор на подарок',
    trigger: 'time',
    schedule: {
      mailing: 'mail.fund',
      name: 'Сбор на подарок',
      hint: 'Напоминание сдать взнос.',
      sendAt: '09:30',
      defaultTime: '09:30',
      custom: false,
    },
    ...over,
  })

const ME = {
  id: 1,
  username: 'admin',
  role: 'admin',
  roleName: 'Администратор',
  permissions: ['mailings.view', 'mailings.manage'],
  isSuperuser: false,
  mustChangePassword: false,
}

function stubApi(
  rows: MailingRow[],
  options: {
    onWrite?: (method: string, path: string, body: unknown) => void
    permissions?: string[]
  } = {},
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url)
      const method = init?.method ?? 'GET'
      if (method !== 'GET') {
        options.onWrite?.(
          method,
          path,
          init?.body ? JSON.parse(String(init.body)) : null,
        )
        return jsonResponse({})
      }
      if (path.includes('auth/me')) {
        return jsonResponse({
          ...ME,
          permissions: options.permissions ?? ME.permissions,
        })
      }
      if (path.includes('roles')) {
        return jsonResponse([
          { id: 1, code: 'hr', name: 'Кадровик', permissions: [], memberCount: 1 },
        ])
      }
      return jsonResponse(rows)
    }),
  )
}

const open = async (name: string) => {
  const user = userEvent.setup()
  const row = (await screen.findByText(name)).closest('li')
  if (!row) throw new Error(`Строка «${name}» не найдена`)
  await user.click(
    await within(row).findByRole('button', { name: 'Настроить' }),
  )
  return { user, row }
}

describe('MailingsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  /**
   * Один список — ради этого всё и делалось.
   *
   * Администратор думает «письмо», а не «текст отдельно, расписание отдельно»;
   * вкладок и слова «системные» на странице быть не должно.
   */
  it('показывает встроенные и свои рассылки одним списком', async () => {
    stubApi([builtinRow(), customRow()])
    renderWithProviders(<MailingsPage />)

    expect(
      await screen.findByText('Напоминание отметить приход'),
    ).toBeInTheDocument()
    expect(screen.getByText('Собрание')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText(/Системные/)).not.toBeInTheDocument()
  })

  it('показывает статус своей рассылки', async () => {
    stubApi([customRow(custom({ status: 'scheduled' }))])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText('Запланирована')).toBeInTheDocument()
  })

  /**
   * Три числа, а не одно: «письмо ушло», «человеку некуда написать» и «Telegram
   * не принял» — разные беды с разным лечением.
   */
  it('разводит «нет чата с ботом» и «не доставлено»', async () => {
    stubApi([
      customRow(
        custom({
          status: 'sent',
          audienceCount: 10,
          reachableCount: 8,
          sentCount: 7,
          failedCount: 1,
        }),
      ),
    ])
    renderWithProviders(<MailingsPage />)

    const line = await screen.findByText(/отправлено 7 из 10/)
    expect(line).toHaveTextContent('без чата с ботом: 2')
    expect(line).toHaveTextContent('не доставлено: 1')
  })

  it('пустую аудиторию называет прямо', async () => {
    stubApi([customRow(custom({ status: 'sent', audienceCount: 0 }))])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText(/Получателей не нашлось/)).toBeInTheDocument()
  })

  // Отправленная рассылка — история: ни изменить, ни отправить повторно.
  it('у отправленной нет кнопок действий', async () => {
    stubApi([customRow(custom({ status: 'sent' }))])
    renderWithProviders(<MailingsPage />)
    await open('Собрание')

    expect(
      screen.queryByRole('button', { name: /Отправить сейчас/ }),
    ).not.toBeInTheDocument()
    expect(
      await screen.findByText(/остаётся историей/),
    ).toBeInTheDocument()
  })

  it('отменить можно только запланированную', async () => {
    stubApi([customRow(custom({ status: 'draft' }))])
    renderWithProviders(<MailingsPage />)
    await open('Собрание')

    expect(
      screen.queryByRole('button', { name: 'Отменить' }),
    ).not.toBeInTheDocument()
  })

  it('«Отправить сейчас» бьёт в свой маршрут', async () => {
    const calls: string[] = []
    stubApi([customRow()], { onWrite: (_m, path) => calls.push(path) })
    renderWithProviders(<MailingsPage />)
    const { user } = await open('Собрание')

    await user.click(screen.getByRole('button', { name: /Отправить сейчас/ }))

    await waitFor(() => expect(calls).toContain('/api/mailings/custom/1/send'))
  })

  // Администратор выбирал «Кадровик», а не `hr`.
  it('аудиторию показывает названиями ролей, а не кодами', async () => {
    stubApi([
      customRow(
        custom({ audienceKind: 'filtered', roleCodes: ['hr'], subdivisions: [] }),
      ),
    ])
    renderWithProviders(<MailingsPage />)

    expect(await screen.findByText(/Кадровик/)).toBeInTheDocument()
  })

  // Текст рассылки человек писал руками, и восстановить его неоткуда.
  it('удаление спрашивает подтверждение', async () => {
    const calls: string[] = []
    stubApi([customRow()], { onWrite: (_m, path) => calls.push(path) })
    renderWithProviders(<MailingsPage />)
    const { user } = await open('Собрание')

    await user.click(screen.getByRole('button', { name: 'Удалить' }))

    expect(calls).toEqual([])
    expect(
      screen.getByRole('button', { name: 'Точно удалить' }),
    ).toBeInTheDocument()
  })

  describe('встроенная рассылка', () => {
    it('текст правится прямо в строке', async () => {
      const writes: { method: string; path: string; body: unknown }[] = []
      stubApi([builtinRow()], {
        onWrite: (method, path, body) => writes.push({ method, path, body }),
      })
      renderWithProviders(<MailingsPage />)
      const { user } = await open('Напоминание отметить приход')

      const field = await screen.findByLabelText(
        'Текст: Напоминание отметить приход',
      )
      await user.clear(field)
      await user.type(field, 'Отметьтесь, пожалуйста.')
      await user.click(screen.getByRole('button', { name: 'Сохранить текст' }))

      await waitFor(() => expect(writes).toHaveLength(1))
      expect(writes[0].path).toContain('/mailings/templates/mail.checkin')
      expect(writes[0].body).toEqual({ body: 'Отметьтесь, пожалуйста.' })
    })

    /**
     * После «Вернуть исходный» в поле должен оказаться встроенный текст.
     *
     * Черновик берётся при монтировании, поэтому редактор пересоздаётся по
     * признаку правки. Без этого сервер вернёт исходный текст, а в поле
     * останется старый — и следующее сохранение вернёт то, что человек только
     * что просил убрать. Страница здесь НЕ перемонтируется: иначе тест прошёл
     * бы и без ключа, проверяя не то.
     */
    it('после сброса в поле встроенный текст, а не прежний свой', async () => {
      let rows = [
        builtinRow({ texts: [template({ custom: true, body: 'Свой текст' })] }),
      ]
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          const path = String(url)
          if (init?.method === 'DELETE') {
            // Сервер удалил свой текст — список теперь отдаёт встроенный.
            rows = [builtinRow()]
            return jsonResponse({})
          }
          if (path.includes('auth/me')) return jsonResponse(ME)
          if (path.includes('roles')) return jsonResponse([])
          return jsonResponse(rows)
        }),
      )
      renderWithProviders(<MailingsPage />)
      const { user } = await open('Напоминание отметить приход')

      const field = await screen.findByLabelText(
        'Текст: Напоминание отметить приход',
      )
      expect(field).toHaveValue('Свой текст')

      await user.click(
        screen.getByRole('button', { name: /Вернуть исходный/ }),
      )

      await waitFor(() =>
        expect(
          screen.getByLabelText('Текст: Напоминание отметить приход'),
        ).toHaveValue('Доброе утро. Отметьте приход.'),
      )
    })

    it('время правится там же', async () => {
      const writes: { method: string; path: string; body: unknown }[] = []
      stubApi(
        [
          builtinRow({
            id: 'mail.fund',
            name: 'Сбор на подарок',
            trigger: 'time',
            texts: [],
            schedule: {
              mailing: 'mail.fund',
              name: 'Сбор на подарок',
              hint: 'Напоминание сдать взнос.',
              sendAt: '09:30',
              defaultTime: '09:30',
              custom: false,
            },
          }),
        ],
        { onWrite: (method, path, body) => writes.push({ method, path, body }) },
      )
      renderWithProviders(<MailingsPage />)
      const { user } = await open('Сбор на подарок')

      await user.click(
        await screen.findByLabelText('Время отправки: Сбор на подарок'),
      )
      const hours = await screen.findAllByRole('button', { name: '11' })
      await user.click(hours[0])
      await user.keyboard('{Escape}')
      await user.click(screen.getByRole('button', { name: 'Сохранить время' }))

      await waitFor(() => expect(writes).toHaveLength(1))
      expect(writes[0].path).toContain('/mailings/schedules/mail.fund')
      expect(writes[0].body).toEqual({ sendAt: '11:30' })
    })

    // Без списка подстановок администратор не знает, что можно вставить, и
    // напишет имя переменной наугад.
    it('перечисляет подстановки и помечает обязательные', async () => {
      stubApi([
        builtinRow({
          texts: [
            template({
              placeholders: [
                { token: 'обращение', hint: 'Готовое приветствие.', required: false },
                { token: 'ссылка', hint: 'Ссылка на пост.', required: true },
              ],
            }),
          ],
        }),
      ])
      renderWithProviders(<MailingsPage />)
      await open('Напоминание отметить приход')

      expect(await screen.findByText('{ссылка}')).toBeInTheDocument()
      expect(screen.getByText('{обращение}')).toBeInTheDocument()
      expect(screen.getByText(/обязательна/)).toBeInTheDocument()
    })

    it('нетронутый текст и нетронутое время сохранить нечем', async () => {
      stubApi([scheduledRow()])
      renderWithProviders(<MailingsPage />)
      await open('Сбор на подарок')

      expect(
        await screen.findByRole('button', { name: 'Сохранить текст' }),
      ).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Сохранить время' }),
      ).toBeDisabled()
    })

    // Возврат к исходному предлагается только там, где есть что возвращать.
    it('«Вернуть исходный» и «Вернуть исходное» есть только у изменённых', async () => {
      stubApi([scheduledRow()])
      const { unmount } = renderWithProviders(<MailingsPage />)
      await open('Сбор на подарок')

      expect(
        screen.queryByRole('button', { name: /Вернуть исходный/ }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Вернуть исходное/ }),
      ).not.toBeInTheDocument()
      unmount()

      stubApi([
        scheduledRow({
          texts: [template({ custom: true, body: 'Свой текст' })],
          schedule: {
            mailing: 'mail.fund',
            name: 'Сбор на подарок',
            hint: 'Напоминание сдать взнос.',
            sendAt: '18:00',
            defaultTime: '09:30',
            custom: true,
          },
        }),
      ])
      renderWithProviders(<MailingsPage />)
      await open('Сбор на подарок')

      expect(
        await screen.findByRole('button', { name: /Вернуть исходный/ }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Вернуть исходное/ }),
      ).toBeInTheDocument()
    })

    it('сбросы бьют в свои маршруты', async () => {
      const writes: { method: string; path: string }[] = []
      stubApi(
        [
          scheduledRow({
            texts: [template({ custom: true, body: 'Свой текст' })],
            schedule: {
              mailing: 'mail.fund',
              name: 'Сбор на подарок',
              hint: 'Напоминание сдать взнос.',
              sendAt: '18:00',
              defaultTime: '09:30',
              custom: true,
            },
          }),
        ],
        { onWrite: (method, path) => writes.push({ method, path }) },
      )
      renderWithProviders(<MailingsPage />)
      const { user } = await open('Сбор на подарок')

      await user.click(
        await screen.findByRole('button', { name: /Вернуть исходный/ }),
      )
      await user.click(screen.getByRole('button', { name: /Вернуть исходное/ }))

      await waitFor(() => expect(writes).toHaveLength(2))
      expect(writes[0]).toMatchObject({ method: 'DELETE' })
      expect(writes[0].path).toContain('/mailings/templates/mail.checkin')
      expect(writes[1].path).toContain('/mailings/schedules/mail.fund')
    })

    it('отказ сервера показывается, а не проглатывается', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          const path = String(url)
          if (init?.method === 'PUT') {
            return new Response(
              JSON.stringify({ message: 'Без {ссылка} письмо теряет смысл' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            )
          }
          if (path.includes('auth/me')) return jsonResponse(ME)
          if (path.includes('roles')) return jsonResponse([])
          return jsonResponse([builtinRow()])
        }),
      )
      renderWithProviders(<MailingsPage />)
      const { user } = await open('Напоминание отметить приход')

      const field = await screen.findByLabelText(
        'Текст: Напоминание отметить приход',
      )
      await user.type(field, ' и ещё раз')
      await user.click(screen.getByRole('button', { name: 'Сохранить текст' }))

      expect(
        await screen.findByText(/Без \{ссылка\} письмо теряет смысл/),
      ).toBeInTheDocument()
    })

    /**
     * У прихода и ухода время своё в каждом подразделении и живёт в «Графиках
     * смен». Промолчать — значит отправить человека искать настройку, которой
     * в этой строке нет.
     */
    it('про приход говорит, где искать его время', async () => {
      stubApi([builtinRow()])
      renderWithProviders(<MailingsPage />)
      await open('Напоминание отметить приход')

      expect(await screen.findByText(/Графики смен/)).toBeInTheDocument()
    })

    it('у договоров в одной строке оба текста', async () => {
      stubApi([
        builtinRow({
          id: 'mail.contracts',
          name: 'Договоры: сводка о сроках',
          trigger: 'time',
          texts: [
            template({
              code: 'mail.contracts.alert',
              mailing: 'mail.contracts',
              name: 'Предупреждение по сотруднику',
            }),
            template({
              code: 'mail.contracts.digest',
              mailing: 'mail.contracts',
              name: 'Заголовок сводки',
            }),
          ],
        }),
      ])
      renderWithProviders(<MailingsPage />)
      await open('Договоры: сводка о сроках')

      expect(
        await screen.findByLabelText('Текст: Предупреждение по сотруднику'),
      ).toBeInTheDocument()
      expect(
        screen.getByLabelText('Текст: Заголовок сводки'),
      ).toBeInTheDocument()
    })
  })

  it('без права на изменение кнопок правки нет', async () => {
    stubApi([builtinRow(), customRow()], { permissions: ['mailings.view'] })
    renderWithProviders(<MailingsPage />)
    await open('Собрание')

    expect(
      screen.queryByRole('button', { name: /Новая рассылка/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Отправить сейчас/ }),
    ).not.toBeInTheDocument()
  })
})
