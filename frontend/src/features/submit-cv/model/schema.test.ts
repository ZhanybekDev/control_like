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
  vacancy: 'Специалист контакт-центра',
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
    favouriteTasks: { selected: ['Работа с клиентами'], other: '' },
    plans: 'Расти до супервайзера',
    dislikes: { selected: ['Низкая зарплата'], other: '' },
  },
  selfRatings: emptyCvForm().selfRatings.map((row) => ({ ...row, score: 4 })),
  family: [
    {
      relation: 'Мать',
      fullName: 'Иванова Гулмира',
      birthDate: '1975-03-02',
      workplace: 'Школа №5',
    },
  ],
  relativesConvicted: 'no',
  documents: {},
  aboutMe: 'Хобби — бег',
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
      ['phone', '+996 509'],
    ] as const)('should_reject_%s', (field, value) => {
      expect(issues({ ...validValues(), [field]: value })).toContain(field)
    })

    it('should_require_a_photo', () => {
      expect(
        issues({ ...validValues(), photo: undefined as unknown as File }),
      ).toContain('photo')
    })

    it('should_not_require_the_optional_fields', () => {
      expect(
        issues({
          ...validValues(),
          middleName: '',
          district: '',
          aboutMe: '',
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

  describe('tables', () => {
    it.each(['education', 'languages', 'experience', 'family'] as const)(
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
            dislikes: { selected: [], other: 'Долгая дорога' },
          },
        }),
      ).toEqual([])
    })

    it('should_reject_a_group_with_neither', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          motivation: {
            ...values.motivation,
            dislikes: { selected: [], other: '' },
          },
        }),
      ).toContain('motivation.dislikes.selected')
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

  describe('family', () => {
    it('should_require_a_relation_a_name_and_a_date_of_birth', () => {
      const values = validValues()
      const broken = issues({
        ...values,
        family: [
          { ...values.family[0], relation: '', fullName: '', birthDate: '' },
        ],
      })
      expect(broken).toContain('family.0.relation')
      expect(broken).toContain('family.0.fullName')
      expect(broken).toContain('family.0.birthDate')
    })

    it('should_not_require_a_workplace', () => {
      const values = validValues()
      expect(
        issues({ ...values, family: [{ ...values.family[0], workplace: '' }] }),
      ).toEqual([])
    })

    it('should_require_an_answer_about_relatives_with_a_conviction', () => {
      expect(
        issues({
          ...validValues(),
          relativesConvicted: undefined as unknown as 'no',
        }),
      ).toContain('relativesConvicted')
    })
  })

  describe('documents', () => {
    it('should_accept_a_questionnaire_with_no_attachments', () => {
      expect(issues({ ...validValues(), documents: {} })).toEqual([])
    })

    it('should_accept_any_subset_of_attachments', () => {
      const pdf = new File(['pdf'], 'diplom.pdf', { type: 'application/pdf' })
      expect(
        issues({ ...validValues(), documents: { diploma: pdf } }),
      ).toEqual([])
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
        dislikes: { selected: [], other: 'Долгая дорога' },
      },
    })
    expect(payload.motivation.favouriteTasks).toEqual(['Обучение'])
    expect(payload.motivation.favouriteTasksOther).toBe('Наставничество')
    expect(payload.motivation.dislikes).toEqual([])
    expect(payload.motivation.dislikesOther).toBe('Долгая дорога')
  })

  it('should_carry_the_family_and_the_conviction_answer', () => {
    const payload = toCvPayload(validValues())
    expect(payload.family).toEqual([
      {
        relation: 'Мать',
        fullName: 'Иванова Гулмира',
        birthDate: '1975-03-02',
        workplace: 'Школа №5',
      },
    ])
    expect(payload.relativesConvicted).toBe('no')
  })

  it('should_not_send_an_age_the_backend_would_reject', () => {
    const payload = toCvPayload(validValues())
    expect(payload.family[0]).not.toHaveProperty('age')
  })
})
