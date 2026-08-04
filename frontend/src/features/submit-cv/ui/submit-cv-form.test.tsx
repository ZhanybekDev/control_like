import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SubmitCvForm } from './submit-cv-form'

const OPTIONS = [
  { id: 1, category: 'city', value: 'Бишкек' },
  // The vacancy dropdown reuses the employee «Должности» list.
  { id: 2, category: 'position', value: 'Специалист контакт-центра' },
]

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// Records submissions so a test can assert what was actually posted.
function stubApi() {
  const posts: RequestInit[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') {
        posts.push(init as RequestInit)
        return json({ id: 1 }, 201)
      }
      return json(OPTIONS)
    }),
  )
  return posts
}

beforeEach(() => {
  // jsdom implements neither, and the form uses both.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  vi.stubGlobal('scrollTo', vi.fn())
})

afterEach(() => vi.unstubAllGlobals())

describe('SubmitCvForm', () => {
  it('should_render_all_eight_sections', async () => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    expect(
      await screen.findByText('Раздел 1. Анкетные данные'),
    ).toBeInTheDocument()
    for (const title of [
      'Раздел 2. Опыт работы',
      'Раздел 3. Мотивация',
      'Раздел 4. Поведенческие вопросы',
      'Раздел 5. Самооценка',
      'Раздел 6. Состав семьи',
      'Раздел 7. Документы',
      'Раздел 8. О себе',
    ]) {
      expect(screen.getByText(title)).toBeInTheDocument()
    }
  })

  it('should_offer_every_section_chip_as_an_anchor', async () => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    expect(await screen.findByRole('link', { name: '1. Данные' })).toHaveAttribute(
      'href',
      '#data',
    )
    expect(screen.getByRole('link', { name: '8. О себе' })).toHaveAttribute(
      'href',
      '#about',
    )
  })

  it('should_block_submitting_an_empty_form_and_explain_why', async () => {
    const posts = stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    await user.click(
      await screen.findByRole('button', { name: 'Отправить анкету' }),
    )

    expect(
      await screen.findByText(
        /Проверьте, что все обязательные поля заполнены/,
      ),
    ).toBeInTheDocument()
    expect(await screen.findAllByText('Не должно быть пустым')).not.toHaveLength(
      0,
    )
    expect(posts).toHaveLength(0)
  })

  it('should_mark_the_chips_of_sections_that_failed_validation', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    await user.click(
      await screen.findByRole('button', { name: 'Отправить анкету' }),
    )

    await waitFor(() =>
      expect(screen.getByRole('link', { name: '2. Опыт' }).className).toContain(
        'text-destructive',
      ),
    )
  })

  it.each([
    'Какое направление вам наиболее интересно? (1-2 варианта)',
    'Почему именно это направление?',
    'Раздел 6. Приоритеты при выборе работы',
    'Желаемая смена',
    'Минимальная зарплата',
    'E-mail',
  ])('should_not_render_the_removed_block_%s', async (label) => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    await screen.findByText('Раздел 1. Анкетные данные')
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it('should_load_the_dropdown_options_from_the_editable_lists', async () => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    const city = await screen.findByLabelText(/Город \/ регион проживания/)
    // The list arrives from GET /config-options, so the option appears a tick
    // after the select itself renders.
    expect(
      await within(city).findByRole('option', { name: 'Бишкек' }),
    ).toBeInTheDocument()
    const vacancy = screen.getByLabelText(/Вакантная должность/)
    expect(
      await within(vacancy).findByRole('option', {
        name: 'Специалист контакт-центра',
      }),
    ).toBeInTheDocument()
  })

  it('should_add_and_remove_an_education_row', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    const addEducation = await screen.findByRole('button', {
      name: 'Добавить образование',
    })
    expect(screen.getAllByLabelText('Учебное заведение')).toHaveLength(1)

    await user.click(addEducation)
    expect(screen.getAllByLabelText('Учебное заведение')).toHaveLength(2)

    await user.click(
      screen.getAllByRole('button', {
        name: 'Удалить запись об образовании',
      })[1],
    )
    expect(screen.getAllByLabelText('Учебное заведение')).toHaveLength(1)
  })

  it('should_keep_the_last_table_row_undeletable', async () => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    expect(
      await screen.findByRole('button', {
        name: 'Удалить запись об образовании',
      }),
    ).toBeDisabled()
  })

  it('should_add_and_remove_a_family_member', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    expect(await screen.findAllByLabelText('ФИО родственника')).toHaveLength(1)
    await user.click(
      screen.getByRole('button', { name: 'Добавить родственника' }),
    )
    expect(screen.getAllByLabelText('ФИО родственника')).toHaveLength(2)

    await user.click(
      screen.getAllByRole('button', { name: 'Удалить родственника' })[1],
    )
    expect(screen.getAllByLabelText('ФИО родственника')).toHaveLength(1)
  })

  it('should_show_the_age_it_derived_from_a_relatives_date_of_birth', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    const birthDate = await screen.findByLabelText('Дата рождения родственника')
    await user.type(birthDate, '1975-03-02')

    // Derived, never typed — so it cannot disagree with the date.
    expect(await screen.findByText(/^Возраст: \d+$/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Возраст')).not.toBeInTheDocument()
  })

  it('should_ask_whether_a_close_relative_has_a_conviction', async () => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    const select = await screen.findByLabelText(
      /Есть ли судимость у ваших близких родственников/,
    )
    expect(within(select).getByRole('option', { name: 'Да' })).toBeInTheDocument()
    expect(within(select).getByRole('option', { name: 'Нет' })).toBeInTheDocument()
    expect(
      within(select).getByRole('option', { name: 'Не знаю' }),
    ).toBeInTheDocument()
  })

  it('should_offer_an_optional_upload_for_each_document_and_name_tunduk', async () => {
    stubApi()
    renderWithProviders(<SubmitCvForm />)

    expect(await screen.findByText('Диплом')).toBeInTheDocument()
    expect(screen.getByText('Справка о несудимости')).toBeInTheDocument()
    expect(screen.getByText('Справка из наркодиспансера')).toBeInTheDocument()
    expect(screen.getAllByText('Можно получить через Тундук')).toHaveLength(2)
  })

  it('should_show_the_name_of_an_attached_document_and_let_it_be_removed', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    const input = await screen.findByLabelText('Прикрепить файл: Диплом')
    await user.upload(
      input,
      new File(['pdf'], 'diplom.pdf', { type: 'application/pdf' }),
    )

    expect(await screen.findByText('diplom.pdf')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Убрать файл: Диплом'))
    expect(screen.queryByText('diplom.pdf')).not.toBeInTheDocument()
  })

  it('should_disable_the_end_date_of_a_row_marked_still_studying', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    const endDate = await screen.findByLabelText('Окончание обучения')
    expect(endDate).not.toBeDisabled()

    await user.click(screen.getByLabelText('Ещё учусь'))
    await waitFor(() => expect(endDate).toBeDisabled())
  })
})
