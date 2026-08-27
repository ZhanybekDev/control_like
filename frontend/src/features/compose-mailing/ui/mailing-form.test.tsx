import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { Mailing, SaveMailingPayload } from '@/entities/mailing'
import { MailingForm } from './mailing-form'

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ROLES = [
  { id: 1, code: 'hr', name: 'Кадровик', permissions: [], memberCount: 1 },
  { id: 2, code: 'user', name: 'Сотрудник', permissions: [], memberCount: 9 },
]

const OPTIONS = [
  { id: 1, category: 'subdivision', value: 'ПССИ Ош' },
  { id: 2, category: 'subdivision', value: 'ПССИ Нарын' },
  { id: 3, category: 'position', value: 'Бухгалтер' },
]

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url).includes('config-options')
        ? jsonResponse(OPTIONS)
        : jsonResponse(ROLES),
    ),
  )
}

const sent = (mailing: Mailing | null = null) => {
  const onSave = vi.fn()
  renderWithProviders(
    <MailingForm
      mailing={mailing}
      saving={false}
      error={null}
      onSave={onSave}
      onCancel={vi.fn()}
    />,
  )
  return onSave
}

const payloadOf = (onSave: ReturnType<typeof vi.fn>): SaveMailingPayload =>
  onSave.mock.calls[0][0] as SaveMailingPayload

describe('MailingForm', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('не даёт сохранить без текста', async () => {
    stubApi()
    sent()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Название'), 'Собрание')

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  })

  it('отправляет текст и признак «всем сотрудникам»', async () => {
    stubApi()
    const onSave = sent()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Название'), 'Собрание')
    await user.type(screen.getByLabelText('Текст сообщения'), 'Завтра в 10:00')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(payloadOf(onSave)).toMatchObject({
      title: 'Собрание',
      body: 'Завтра в 10:00',
      audienceKind: 'all',
      roleCodes: [],
      scheduledDate: null,
      scheduledTime: null,
    })
  })

  /**
   * Пустой набор — это «никому», а не «всем».
   *
   * Сохранить такую рассылку нельзя: иначе снятая по недосмотру галочка
   * отправила бы письмо всей организации.
   */
  it('«выбранным» без единой отметки сохранить нельзя', async () => {
    stubApi()
    sent()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Название'), 'Собрание')
    await user.type(screen.getByLabelText('Текст сообщения'), 'Завтра в 10:00')
    await user.click(
      screen.getByRole('radio', { name: 'Выбранным ролям и подразделениям' }),
    )

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    expect(
      screen.getByText(/Отметьте хотя бы одну роль или подразделение/),
    ).toBeInTheDocument()
  })

  it('отправляет выбранные роли и подразделения', async () => {
    stubApi()
    const onSave = sent()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Название'), 'Собрание')
    await user.type(screen.getByLabelText('Текст сообщения'), 'Завтра в 10:00')
    await user.click(
      screen.getByRole('radio', { name: 'Выбранным ролям и подразделениям' }),
    )
    await user.click(await screen.findByRole('checkbox', { name: 'Кадровик' }))
    await user.click(screen.getByRole('checkbox', { name: 'ПССИ Ош' }))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(payloadOf(onSave)).toMatchObject({
      audienceKind: 'filtered',
      roleCodes: ['hr'],
      subdivisions: ['ПССИ Ош'],
    })
  })

  it('подразделения берёт только из своего справочника', async () => {
    stubApi()
    sent()
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('radio', { name: 'Выбранным ролям и подразделениям' }),
    )

    expect(await screen.findByRole('checkbox', { name: 'ПССИ Ош' })).toBeInTheDocument()
    // «Бухгалтер» — должность, а не подразделение: попади она в список, письмо
    // ушло бы по фильтру, который ничему не соответствует.
    expect(
      screen.queryByRole('checkbox', { name: 'Бухгалтер' }),
    ).not.toBeInTheDocument()
  })

  it('время показывается только при отправке по расписанию', async () => {
    stubApi()
    sent()
    const user = userEvent.setup()

    expect(screen.queryByLabelText('Время отправки')).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'В назначенное время' }))

    expect(screen.getByLabelText('Время отправки')).toBeInTheDocument()
    expect(screen.getByText('По времени Бишкека')).toBeInTheDocument()
  })

  /**
   * Дата и время уходят как их набрал человек.
   *
   * Момент из них собирает сервер по зоне приложения: переведи время здесь — и
   * администратор, зашедший из другой зоны, промахнётся на шесть часов.
   */
  it('дату и время отдаёт как есть, без перевода в момент', async () => {
    stubApi()
    const scheduled: Mailing = {
      id: 1,
      title: 'Собрание',
      body: 'Завтра в 10:00',
      audienceKind: 'all',
      roleCodes: [],
      subdivisions: [],
      status: 'scheduled',
      // 13:00 UTC = 19:00 в Бишкеке.
      scheduledAt: '2030-05-17T13:00:00.000Z',
      sentAt: null,
      audienceCount: 0,
      reachableCount: 0,
      sentCount: 0,
      failedCount: 0,
      createdAt: '2026-08-27T06:00:00.000Z',
    }
    const onSave = sent(scheduled)
    const user = userEvent.setup()

    // TimePicker — кнопка с выпадающим списком, а не поле ввода: значение
    // видно текстом.
    expect(screen.getByLabelText('Время отправки')).toHaveTextContent('19:00')

    await user.click(screen.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(payloadOf(onSave)).toMatchObject({
      scheduledDate: '2030-05-17',
      scheduledTime: '19:00',
    })
  })
})
