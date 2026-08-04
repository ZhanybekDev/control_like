import { describe, expect, it } from 'vitest'
import {
  cvFormSchema,
  emptyCvForm,
  toCvPayload,
  type CvFormValues,
} from './schema'

// A completely filled questionnaire; each test breaks exactly one thing.
const validValues = (): CvFormValues => ({
  ...emptyCvForm(),
  photo: new File(['bytes'], 'photo.jpg', { type: 'image/jpeg' }),
  lastName: 'Иванова',
  firstName: 'Айгерим',
  middleName: 'Бакытовна',
  birthDate: '2000-05-14',
  city: 'Бишкек',
  district: 'Аламедин-1',
  phone: '+996 509 311 322',
  email: 'name@mail.com',
  vacancy: 'Специалист контакт-центра',
  shift: 'Дневная',
  interests: ['Консультация клиентов банка'],
  interestsReason: 'Люблю помогать людям',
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
  languages: [
    { language: 'Кыргызский', level: 5, usedWhere: 'Работа с клиентами' },
  ],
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
    favouriteTasks: { selected: ['Работа с клиентами'], other: '' },
    plans: 'Расти до супервайзера',
  },
  selfRatings: emptyCvForm().selfRatings.map((row) => ({ ...row, score: 4 })),
  priorities: emptyCvForm().priorities.map((row, index) => ({
    ...row,
    rank: index + 1,
  })),
  dislikes: { selected: ['Низкая зарплата'], other: '' },
  aboutMe: 'Хобби — бег',
  minSalary: '30000',
  desiredSalary: '45000',
  availableFrom: '2026-09-01',
  consent: true,
})

// Dotted paths of every issue, so a test can assert which field was rejected.
const issues = (values: CvFormValues): string[] => {
  const result = cvFormSchema.safeParse(values)
  return result.success ? [] : result.error.issues.map((i) => i.path.join('.'))
}

describe('cvFormSchema', () => {
  it('should_accept_a_fully_answered_questionnaire', () => {
    expect(issues(validValues())).toEqual([])
  })

  it('should_reject_an_untouched_form', () => {
    expect(issues(emptyCvForm()).length).toBeGreaterThan(0)
  })

  describe('required identity fields', () => {
    it.each([
      ['lastName', ''],
      ['firstName', ''],
      ['birthDate', ''],
      ['city', ''],
      ['vacancy', ''],
      ['shift', ''],
      ['email', 'not-an-email'],
      ['phone', '+996 509'],
    ] as const)('should_reject_%s', (field, value) => {
      expect(issues({ ...validValues(), [field]: value })).toContain(field)
    })

    it('should_require_a_photo', () => {
      const values = validValues()
      expect(
        issues({ ...values, photo: undefined as unknown as File }),
      ).toContain('photo')
    })

    it('should_not_require_the_optional_fields', () => {
      expect(
        issues({
          ...validValues(),
          middleName: '',
          district: '',
          minSalary: '',
          desiredSalary: '',
          availableFrom: '',
          aboutMe: '',
          interestsReason: '',
        }),
      ).toEqual([])
    })
  })

  describe('consent', () => {
    it('should_reject_an_unticked_checkbox', () => {
      expect(
        issues({ ...validValues(), consent: false as unknown as true }),
      ).toContain('consent')
    })
  })

  describe('interests', () => {
    it('should_require_at_least_one', () => {
      expect(issues({ ...validValues(), interests: [] })).toContain('interests')
    })

    it('should_reject_more_than_two', () => {
      expect(
        issues({
          ...validValues(),
          interests: [
            'Консультация клиентов банка',
            'Поддержка абонентов интернет-провайдера',
            'Готов(а) рассмотреть любое направление',
          ],
        }),
      ).toContain('interests')
    })
  })

  describe('tables', () => {
    it.each(['education', 'languages', 'experience'] as const)(
      'should_require_at_least_one_%s_row',
      (field) => {
        expect(issues({ ...validValues(), [field]: [] })).toContain(field)
      },
    )

    it('should_reject_a_language_row_with_no_level', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          languages: [
            { ...values.languages[0], level: null as unknown as number },
          ],
        }),
      ).toContain('languages.0.level')
    })

    it('should_reject_an_experience_row_with_no_organization', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          experience: [{ ...values.experience[0], organization: '' }],
        }),
      ).toContain('experience.0.organization')
    })
  })

  describe('«Ещё учусь»', () => {
    it('should_not_require_an_end_date_while_still_studying', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          education: [
            { ...values.education[0], endDate: '', stillStudying: true },
          ],
        }),
      ).toEqual([])
    })

    it('should_require_an_end_date_otherwise', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          education: [
            { ...values.education[0], endDate: '', stillStudying: false },
          ],
        }),
      ).toContain('education.0.endDate')
    })
  })

  describe('«Другое:» groups', () => {
    it('should_accept_only_the_other_text', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          motivation: {
            ...values.motivation,
            favouriteTasks: { selected: [], other: 'Наставничество' },
          },
          dislikes: { selected: [], other: 'Долгая дорога' },
        }),
      ).toEqual([])
    })

    it('should_reject_a_group_with_neither', () => {
      const values = validValues()
      expect(
        issues({ ...values, dislikes: { selected: [], other: '' } }),
      ).toContain('dislikes.selected')
    })
  })

  describe('self ratings', () => {
    it('should_require_every_trait_to_be_scored', () => {
      const values = validValues()
      const selfRatings = values.selfRatings.map((row, index) =>
        index === 2 ? { ...row, score: null as unknown as number } : row,
      )
      expect(issues({ ...values, selfRatings })).toContain('selfRatings.2.score')
    })
  })

  describe('priorities', () => {
    it('should_report_how_many_ranks_are_still_missing', () => {
      const values = validValues()
      const priorities = values.priorities.map((row, index) =>
        index < 2 ? { ...row, rank: null } : row,
      )
      const result = cvFormSchema.safeParse({ ...values, priorities })
      expect(result.success).toBe(false)
      if (result.success) return
      expect(result.error.issues.map((i) => i.message)).toContain(
        'Расставьте приоритет для всех пунктов (осталось: 2)',
      )
    })

    it('should_reject_a_rank_used_twice', () => {
      const values = validValues()
      const priorities = values.priorities.map((row) => ({ ...row, rank: 1 }))
      const result = cvFormSchema.safeParse({ ...values, priorities })
      expect(result.success).toBe(false)
      if (result.success) return
      expect(result.error.issues.map((i) => i.message)).toContain(
        'Каждую цифру можно использовать только один раз',
      )
    })
  })
})

describe('toCvPayload', () => {
  it('should_canonicalise_the_phone_number', () => {
    expect(toCvPayload(validValues()).phone).toBe('+996509311322')
  })

  it('should_turn_blank_optional_text_into_null', () => {
    const payload = toCvPayload({
      ...validValues(),
      middleName: '  ',
      district: '',
      aboutMe: '',
    })
    expect(payload.middleName).toBeNull()
    expect(payload.district).toBeNull()
    expect(payload.aboutMe).toBeNull()
  })

  it('should_turn_blank_salaries_into_null_and_digits_into_numbers', () => {
    const payload = toCvPayload({
      ...validValues(),
      minSalary: '',
      desiredSalary: '45000',
    })
    expect(payload.minSalary).toBeNull()
    expect(payload.desiredSalary).toBe(45000)
  })

  it('should_drop_the_end_date_of_a_row_that_is_still_studying', () => {
    const values = validValues()
    const payload = toCvPayload({
      ...values,
      education: [
        { ...values.education[0], endDate: '2022-06-30', stillStudying: true },
      ],
    })
    expect(payload.education[0].endDate).toBeNull()
  })

  it('should_flatten_the_other_text_out_of_the_checkbox_groups', () => {
    const values = validValues()
    const payload = toCvPayload({
      ...values,
      motivation: {
        ...values.motivation,
        favouriteTasks: { selected: ['Обучение'], other: 'Наставничество' },
      },
      dislikes: { selected: [], other: 'Долгая дорога' },
    })
    expect(payload.motivation.favouriteTasks).toEqual(['Обучение'])
    expect(payload.motivation.favouriteTasksOther).toBe('Наставничество')
    expect(payload.dislikes).toEqual([])
    expect(payload.dislikesOther).toBe('Долгая дорога')
  })
})
