import { describe, expect, it } from 'vitest'
import { CV_SERVICE_RECORD_LABELS } from '@/entities/cv-application'
import {
  cvFormSchema,
  emptyCvForm,
  forDraft,
  toCvPayload,
  withAddedSections,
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
  phone: '+996 (509) 31-13-22',
  vacancy: 'Специалист контакт-центра',
  personal: {
    gender: 'female',
    nationality: 'Кыргыз',
    citizenship: 'Кыргызская Республика',
    passportNumber: 'ID 1234567',
    passportIssuedBy: 'МКК 50-08',
    homeAddress: 'г. Бишкек, ул. Киевская, д. 100, кв. 5',
  },
  serviceRecord: {
    ...emptyCvForm().serviceRecord,
    party: 'Беспартийная',
    governmentAwards: 'Медаль «Данк»',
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

  describe('personnel-record fields', () => {
    it('should_require_a_gender', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          personal: {
            ...values.personal,
            gender: undefined as unknown as 'male',
          },
        }),
      ).toContain('personal.gender')
    })

    // Mirrors the DTO. Without it the backend is the first to notice, and it can
    // only answer with a generic 400 that names no field.
    it('should_reject_a_one_line_answer_longer_than_the_backend_accepts', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          personal: { ...values.personal, nationality: 'а'.repeat(256) },
        }),
      ).toContain('personal.nationality')
    })

    it('should_reject_a_long_answer_longer_than_the_backend_accepts', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          serviceRecord: {
            ...values.serviceRecord,
            scientificWorks: 'а'.repeat(5001),
          },
        }),
      ).toContain('serviceRecord.scientificWorks')
    })

    it('should_accept_a_long_answer_at_the_limit', () => {
      const values = validValues()
      expect(
        issues({
          ...values,
          serviceRecord: {
            ...values.serviceRecord,
            scientificWorks: 'а'.repeat(5000),
          },
        }),
      ).toEqual([])
    })

    it('should_label_every_service_record_question_for_the_admin', () => {
      // The form, the payload and the admin labels are three lists of the same
      // questions. This is the one that is not compile-checked against the
      // other two, so it is checked here.
      expect(Object.keys(CV_SERVICE_RECORD_LABELS).sort()).toEqual(
        Object.keys(emptyCvForm().serviceRecord).sort(),
      )
    })

    it('should_not_require_anything_else_in_the_two_new_groups', () => {
      expect(
        issues({
          ...validValues(),
          personal: { ...emptyCvForm().personal, gender: 'male' },
          serviceRecord: emptyCvForm().serviceRecord,
        }),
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

  it('should_carry_the_personnel_record_answers_and_null_the_blank_ones', () => {
    const values = validValues()
    const payload = toCvPayload({
      ...values,
      personal: { ...values.personal, nationality: '  ' },
    })
    expect(payload.personal.gender).toBe('female')
    expect(payload.personal.nationality).toBeNull()
    expect(payload.personal.passportNumber).toBe('ID 1234567')
    expect(payload.serviceRecord.party).toBe('Беспартийная')
    expect(payload.serviceRecord.governmentAwards).toBe('Медаль «Данк»')
    expect(payload.serviceRecord.academicDegree).toBeNull()
  })
})

describe('forDraft', () => {
  // /apply is public and may be filled in on a shared computer, so the identity
  // document is the one thing never written to that computer's disk.
  it('should_keep_the_passport_out_of_what_is_stored', () => {
    const stored = forDraft(validValues())
    expect(stored.personal.passportNumber).toBe('')
    expect(stored.personal.passportIssuedBy).toBe('')
  })

  it('should_store_every_other_answer_untouched', () => {
    const values = validValues()
    const stored = forDraft(values)
    expect(stored.personal.homeAddress).toBe(values.personal.homeAddress)
    expect(stored.personal.gender).toBe('female')
    expect(stored.lastName).toBe('Иванова')
    expect(stored.serviceRecord).toEqual(values.serviceRecord)
  })

  it('should_not_mutate_the_form_values_it_was_given', () => {
    const values = validValues()
    forDraft(values)
    expect(values.personal.passportNumber).toBe('ID 1234567')
  })
})

describe('withAddedSections', () => {
  it('should_fill_the_groups_a_draft_saved_before_them_has_no_keys_for', () => {
    const old: Partial<CvFormValues> = { ...validValues() }
    delete old.personal
    delete old.serviceRecord
    const restored = withAddedSections(old as CvFormValues)
    expect(restored.personal).toEqual(emptyCvForm().personal)
    expect(restored.serviceRecord).toEqual(emptyCvForm().serviceRecord)
  })

  it('should_leave_an_answered_group_untouched', () => {
    const values = validValues()
    expect(withAddedSections(values).personal).toEqual(values.personal)
    expect(withAddedSections(values).serviceRecord).toEqual(
      values.serviceRecord,
    )
  })
})
