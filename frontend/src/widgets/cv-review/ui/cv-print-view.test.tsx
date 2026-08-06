import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { allNull } from '@/shared/lib/test-utils'
import {
  CV_SERVICE_RECORD_LABELS,
  type CvApplication,
} from '@/entities/cv-application'
import { CvPrintView } from './cv-print-view'

const cv: CvApplication = {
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
  documents: [
    { kind: 'diploma', fileName: 'diplom.pdf', mime: 'application/pdf' },
    {
      kind: 'criminalRecord',
      fileName: 'nesudimost.pdf',
      mime: 'application/pdf',
    },
    { kind: 'narcology', fileName: 'narko.pdf', mime: 'application/pdf' },
  ],
  answers: {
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
        achievements: 'Оценка клиентов 4,8/5',
        leaveReason: 'Переезд',
      },
    ],
    motivation: {
      attraction: 'Интересные задачи',
      favouriteTasks: ['Работа с клиентами'],
      favouriteTasksOther: 'Наставничество',
      plans: 'Расти до супервайзера',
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
    selfRatings: [{ trait: 'Ответственность', score: 5, example: 'Пример' }],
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
  },
}

// A questionnaire submitted before «Раздел 2» existed, as the migration leaves
// it: both groups present, every answer null.
const legacyCv: CvApplication = {
  ...cv,
  answers: {
    ...cv.answers,
    personal: allNull(cv.answers.personal),
    serviceRecord: allNull(cv.answers.serviceRecord),
  },
}

describe('CvPrintView', () => {
  it('should_carry_every_section_of_the_questionnaire', () => {
    render(<CvPrintView cv={cv} photoDataUrl={null} />)

    for (const heading of [
      'Образование',
      'Знание языков',
      'Дополнительные сведения',
      'Опыт работы',
      'Мотивация',
      'Поведенческие вопросы',
      'Самооценка',
      'Состав семьи',
      'О себе',
    ]) {
      expect(screen.getByText(heading)).toBeInTheDocument()
    }
    expect(screen.getByText('Иванова Айгерим Бакытовна')).toBeInTheDocument()
    expect(screen.getByText('КНУ им. Баласагына')).toBeInTheDocument()
    expect(screen.getByText('Колл-центр X')).toBeInTheDocument()
    expect(screen.getByText('Конфликтный клиент')).toBeInTheDocument()
    expect(screen.getByText('Иванова Гулмира')).toBeInTheDocument()
    expect(screen.getByText('Хобби — бег')).toBeInTheDocument()
  })

  it('should_print_the_personnel_record_answers', () => {
    render(<CvPrintView cv={cv} photoDataUrl={null} />)

    expect(screen.getByText('Женский')).toBeInTheDocument()
    expect(screen.getByText('Кыргыз')).toBeInTheDocument()
    expect(screen.getByText('ID 1234567')).toBeInTheDocument()
    expect(
      screen.getByText('г. Бишкек, ул. Киевская, д. 100, кв. 5'),
    ).toBeInTheDocument()
    expect(screen.getByText('Медаль «Данк»')).toBeInTheDocument()
    // An unanswered question still prints its row, so the reader can tell it
    // was asked and left blank rather than dropped.
    expect(screen.getByText('Научные труды и изобретения')).toBeInTheDocument()
  })

  it('should_print_every_question_of_the_service_record', () => {
    render(<CvPrintView cv={cv} photoDataUrl={null} />)

    // Exhaustive on purpose: a question added to the answers document but not to
    // the labels would otherwise be stored and never printed.
    for (const label of Object.values(CV_SERVICE_RECORD_LABELS)) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  // The questionnaires that were submitted before «Раздел 2» existed. The
  // migration gives them the keys with null answers, and this is the render
  // that has to survive it — the whole reason `gender` is nullable.
  it('should_render_a_questionnaire_answered_before_these_questions_existed', () => {
    render(<CvPrintView cv={legacyCv} photoDataUrl={null} />)

    expect(screen.getByText('Иванова Айгерим Бакытовна')).toBeInTheDocument()
    expect(screen.getByText('Дополнительные сведения')).toBeInTheDocument()
    // «Пол» falls back to a dash, never to a guessed answer.
    expect(screen.queryByText('Мужской')).not.toBeInTheDocument()
    expect(screen.queryByText('Женский')).not.toBeInTheDocument()
    for (const label of Object.values(CV_SERVICE_RECORD_LABELS)) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  // The whole point of the requirement: the CV goes out, the certificates
  // do not.
  it('should_leave_the_attached_documents_out', () => {
    render(<CvPrintView cv={cv} photoDataUrl={null} />)

    for (const omitted of [
      'Документы',
      'Диплом',
      'Справка о несудимости',
      'Справка из наркодиспансера',
      'diplom.pdf',
      'nesudimost.pdf',
      'narko.pdf',
    ]) {
      expect(screen.queryByText(omitted)).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(
      screen.getByText(/Приложенные документы в этот файл не включены/),
    ).toBeInTheDocument()
  })

  it('should_keep_the_other_text_of_a_checkbox_group', () => {
    render(<CvPrintView cv={cv} photoDataUrl={null} />)
    expect(
      screen.getByText('Работа с клиентами; Другое: Наставничество'),
    ).toBeInTheDocument()
  })

  it('should_show_ages_derived_from_the_dates_of_birth', () => {
    render(<CvPrintView cv={cv} photoDataUrl={null} />)
    // Both the candidate's own age and the relative's are computed, never
    // stored, so they cannot go stale.
    // Once in the header for the candidate, once as a family-table column.
    expect(screen.getAllByText('Возраст')).toHaveLength(2)
    expect(screen.getAllByText(/^\d{2}$/).length).toBeGreaterThan(0)
  })

  it('should_embed_the_photo_when_one_was_loaded', () => {
    const { container, rerender } = render(
      <CvPrintView cv={cv} photoDataUrl={null} />,
    )
    expect(container.querySelector('img')).toBeNull()

    rerender(<CvPrintView cv={cv} photoDataUrl="data:image/jpeg;base64,AAA" />)
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'data:image/jpeg;base64,AAA',
    )
  })
})
