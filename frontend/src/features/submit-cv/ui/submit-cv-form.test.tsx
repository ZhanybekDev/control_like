import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { SubmitCvForm } from './submit-cv-form'

const OPTIONS = [
  { id: 1, category: 'city', value: 'Бишкек' },
  { id: 2, category: 'vacancy', value: 'Специалист контакт-центра' },
  { id: 3, category: 'shift', value: 'Дневная' },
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
  it('should_render_all_seven_sections', async () => {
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
      'Раздел 6. Приоритеты при выборе работы',
      'Раздел 7. О себе',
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
    expect(screen.getByRole('link', { name: '7. О себе' })).toHaveAttribute(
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

    const addButtons = await screen.findAllByRole('button', {
      name: 'Добавить запись',
    })
    expect(screen.getAllByLabelText('Учебное заведение')).toHaveLength(1)

    await user.click(addButtons[0])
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

  it('should_disable_a_priority_rank_already_used_by_another_item', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<SubmitCvForm />)

    const career = await screen.findByRole('group', {
      name: 'Приоритет: Карьера',
    })
    await user.click(within(career).getByRole('button', { name: '10' }))

    const money = screen.getByRole('group', { name: 'Приоритет: Деньги' })
    await waitFor(() =>
      expect(within(money).getByRole('button', { name: '10' })).toBeDisabled(),
    )
    // The item that owns the rank keeps its own button enabled and pressed.
    expect(within(career).getByRole('button', { name: '10' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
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
