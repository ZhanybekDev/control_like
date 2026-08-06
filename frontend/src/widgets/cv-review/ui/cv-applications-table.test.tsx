import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { allNull, renderWithProviders } from '@/shared/lib/test-utils'
import {
  CV_SERVICE_RECORD_LABELS,
  type CvAnswers,
} from '@/entities/cv-application'
import { CvApplicationsTable } from './cv-applications-table'

const APPLICATIONS = [
  {
    id: 1,
    status: 'new',
    lastName: 'Иванова',
    firstName: 'Айгерим',
    middleName: 'Бакытовна',
    birthDate: '2000-05-14',
    city: 'Бишкек',
    district: 'Аламедин-1',
    phone: '+996509311322',
    vacancy: 'Специалист контакт-центра',
    photoMime: 'image/jpeg',
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
  },
  {
    id: 2,
    status: 'rejected',
    lastName: 'Петров',
    firstName: 'Иван',
    middleName: null,
    birthDate: '1998-02-02',
    city: 'Ош',
    district: null,
    phone: '+996700111222',
    vacancy: 'Оператор',
    photoMime: 'image/jpeg',
    createdAt: '2026-08-02T10:00:00.000Z',
    updatedAt: '2026-08-02T10:00:00.000Z',
  },
]

const ANSWERS: CvAnswers = {
  personal: {
    gender: 'female',
    nationality: 'Кыргыз',
    citizenship: 'Кыргызская Республика',
    passportNumber: 'ID 1234567',
    passportIssuedBy: 'МКК 50-08',
    homeAddress: 'г. Бишкек, ул. Киевская, д. 100, кв. 5',
  },
  serviceRecord: {
    party: 'Беспартийная',
    academicDegree: null,
    scientificWorks: null,
    professionalDevelopment: null,
    concurrentEmployment: null,
    staysAbroad: null,
    electedBodies: null,
    governmentAwards: 'Медаль «Данк»',
    specialTitles: null,
    militaryService: 'Невоеннообязанная',
    militaryOffice: null,
  },
  education: [
    {
      institution: 'КНУ им. Баласагына',
      speciality: 'Экономика',
      form: 'Очная',
      startDate: '2018-09-01',
      endDate: '2022-06-30',
      stillStudying: false,
    },
  ],
  languages: [{ language: 'Кыргызский', level: 5 }],
  experience: [
    {
      organization: 'Колл-центр X',
      startDate: '2022-07-01',
      endDate: '2025-12-31',
      position: 'Оператор',
      achievements: 'Оценка 4,8/5',
      leaveReason: 'Переезд',
    },
  ],
  motivation: {
    attraction: 'Интересные задачи',
    favouriteTasks: ['Работа с клиентами'],
    favouriteTasksOther: null,
    plans: null,
    dislikes: ['Низкая зарплата'],
    dislikesOther: null,
  },
  behavioural: {
    hardestSituation: 'Конфликтный клиент',
    biggestMistake: null,
    conflict: null,
    extraResponsibility: null,
    achievement: null,
  },
  selfRatings: [
    { trait: 'Ответственность', score: 5, example: 'Пример' },
  ],
  family: [
    {
      relation: 'Мать',
      fullName: 'Иванова Гулмира',
      birthDate: '1975-03-02',
      workplace: 'Школа №5',
    },
  ],
  relativesConvicted: 'no',
  aboutMe: 'Хобби — бег',
  consent: true,
}

// A questionnaire submitted before «Раздел 2» existed, as the migration leaves
// it: both groups present, every answer null.
const LEGACY_ANSWERS: CvAnswers = {
  ...ANSWERS,
  personal: allNull(ANSWERS.personal),
  serviceRecord: allNull(ANSWERS.serviceRecord),
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// Serves the list, one detail, and records every mutating call.
function stubApi(answers: CvAnswers = ANSWERS) {
  const calls: Array<{ url: string; method: string; body: unknown }> = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({
        url,
        method,
        body:
          typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      })
      if (method === 'DELETE') return new Response(null, { status: 204 })
      if (method === 'PATCH') return json({ ...APPLICATIONS[0], status: 'invited' })
      if (url.includes('/photo')) return new Response(new Blob(['x']))
      if (/\/cv-applications\/\d+$/.test(url)) {
        return json({
          ...APPLICATIONS[0],
          documents: [
            {
              kind: 'diploma',
              fileName: 'diplom.pdf',
              mime: 'application/pdf',
            },
          ],
          answers,
        })
      }
      return json(APPLICATIONS)
    }),
  )
  return calls
}

afterEach(() => vi.unstubAllGlobals())

describe('CvApplicationsTable', () => {
  it('should_list_every_questionnaire', async () => {
    stubApi()
    renderWithProviders(<CvApplicationsTable />)

    expect(await screen.findByText('Иванова Айгерим Бакытовна')).toBeInTheDocument()
    expect(screen.getByText('Петров Иван')).toBeInTheDocument()
  })

  it('should_filter_by_status', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    await user.selectOptions(
      screen.getByLabelText('Фильтр по статусу'),
      'rejected',
    )

    expect(screen.queryByText('Иванова Айгерим Бакытовна')).not.toBeInTheDocument()
    expect(screen.getByText('Петров Иван')).toBeInTheDocument()
  })

  it('should_not_offer_a_vacancy_filter', async () => {
    stubApi()
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    expect(screen.queryByLabelText('Фильтр по вакансии')).not.toBeInTheDocument()
  })

  it('should_still_find_a_candidate_by_vacancy_through_the_search_box', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    await user.type(screen.getByLabelText('Поиск по анкетам'), 'Оператор')

    await waitFor(() =>
      expect(
        screen.queryByText('Иванова Айгерим Бакытовна'),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Петров Иван')).toBeInTheDocument()
  })

  it('should_search_by_phone', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    await user.type(screen.getByLabelText('Поиск по анкетам'), '700111222')

    await waitFor(() =>
      expect(
        screen.queryByText('Иванова Айгерим Бакытовна'),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Петров Иван')).toBeInTheDocument()
  })

  it('should_say_so_when_a_filter_matches_nothing', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    await user.type(screen.getByLabelText('Поиск по анкетам'), 'нет такого')

    expect(
      await screen.findByText('Ничего не найдено по заданному фильтру.'),
    ).toBeInTheDocument()
  })

  it('should_patch_the_status_of_a_row', async () => {
    const calls = stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    await user.selectOptions(
      screen.getAllByLabelText('Статус анкеты')[0],
      'invited',
    )

    await waitFor(() =>
      expect(
        calls.find((call) => call.method === 'PATCH'),
      ).toMatchObject({ body: { status: 'invited' } }),
    )
  })

  it('should_open_the_full_questionnaire_from_a_row', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await user.click(await screen.findByText('Иванова Айгерим Бакытовна'))

    const dialog = await screen.findByRole('dialog')
    expect(
      await within(dialog).findByText('Образование'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('КНУ им. Баласагына')).toBeInTheDocument()
    expect(within(dialog).getByText('Конфликтный клиент')).toBeInTheDocument()
  })

  it('should_show_every_personnel_record_answer', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await user.click(await screen.findByText('Иванова Айгерим Бакытовна'))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Личные данные')).toBeInTheDocument()
    expect(within(dialog).getByText('Женский')).toBeInTheDocument()
    expect(within(dialog).getByText('ID 1234567')).toBeInTheDocument()
    // Exhaustive: a question added to the answers document but not to the
    // labels would otherwise be stored and never shown to the admin.
    for (const label of Object.values(CV_SERVICE_RECORD_LABELS)) {
      expect(within(dialog).getByText(label)).toBeInTheDocument()
    }
  })

  // The questionnaires submitted before «Раздел 2» existed, as the migration
  // leaves them: keys present, every answer null. This render is the whole
  // reason `personal.gender` is nullable.
  it('should_open_a_questionnaire_answered_before_these_questions_existed', async () => {
    stubApi(LEGACY_ANSWERS)
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await user.click(await screen.findByText('Иванова Айгерим Бакытовна'))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Личные данные')).toBeInTheDocument()
    // A dash, never a guessed answer.
    expect(within(dialog).queryByText('Мужской')).not.toBeInTheDocument()
    expect(within(dialog).queryByText('Женский')).not.toBeInTheDocument()
    expect(within(dialog).getByText('Образование')).toBeInTheDocument()
  })

  it('should_show_the_family_with_a_derived_age_and_the_conviction_answer', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await user.click(await screen.findByText('Иванова Айгерим Бакытовна'))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Состав семьи')).toBeInTheDocument()
    expect(within(dialog).getByText('Иванова Гулмира')).toBeInTheDocument()
    expect(
      within(dialog).getByText('Судимость у близких родственников'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Нет')).toBeInTheDocument()
  })

  it('should_link_an_attached_document_and_say_when_one_is_missing', async () => {
    stubApi()
    const user = userEvent.setup()
    renderWithProviders(<CvApplicationsTable />)

    await user.click(await screen.findByText('Иванова Айгерим Бакытовна'))

    const dialog = await screen.findByRole('dialog')
    const link = await within(dialog).findByRole('link', {
      name: /diplom\.pdf/,
    })
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining('/cv-applications/1/documents/diploma'),
    )
    // The two справки were never attached.
    expect(within(dialog).getAllByText('Не приложен')).toHaveLength(2)
  })

  it('should_delete_only_after_confirmation', async () => {
    const calls = stubApi()
    const user = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(false))
    renderWithProviders(<CvApplicationsTable />)

    await screen.findByText('Иванова Айгерим Бакытовна')
    await user.click(
      screen.getByLabelText('Удалить анкету: Иванова Айгерим Бакытовна'),
    )
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)

    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    await user.click(
      screen.getByLabelText('Удалить анкету: Иванова Айгерим Бакытовна'),
    )
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'DELETE')).toBe(true),
    )
  })
})
