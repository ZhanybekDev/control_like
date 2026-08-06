// Decorator metadata is normally installed by @nestjs/core at bootstrap; this
// spec exercises the DTO in isolation, so it loads the polyfill itself.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { CreateCvApplicationDto } from './create-cv-application.dto';

// Mirrors the global pipe in main.ts, so a payload that passes here passes in
// production and vice versa.
const PIPE_OPTIONS = {
  whitelist: true,
  forbidNonWhitelisted: true,
} as const;

// Flattens nested errors into dotted paths ("education.0.institution") so a test
// can assert which field was rejected, not merely that something was.
const paths = (errors: ValidationError[], prefix = ''): string[] =>
  errors.flatMap((error) => {
    const here = prefix ? `${prefix}.${error.property}` : error.property;
    const children = error.children?.length ? paths(error.children, here) : [];
    return error.constraints ? [here, ...children] : children;
  });

const failures = (payload: Record<string, unknown>): string[] =>
  paths(
    validateSync(
      plainToInstance(CreateCvApplicationDto, payload),
      PIPE_OPTIONS,
    ),
  );

const transformed = (
  payload: Record<string, unknown>,
): CreateCvApplicationDto => plainToInstance(CreateCvApplicationDto, payload);

// A complete, valid questionnaire. Every test starts from this and breaks one
// thing, so a failure names exactly the rule under test.
const validPayload = (): Record<string, unknown> => ({
  lastName: 'Иванова',
  firstName: 'Айгерим',
  middleName: 'Бакытовна',
  birthDate: '2000-05-14',
  city: 'Бишкек',
  district: 'Аламедин-1',
  phone: '+996509311322',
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
    party: 'Беспартийная',
    academicDegree: null,
    scientificWorks: null,
    professionalDevelopment: 'Курс «Клиентский сервис», 2024',
    concurrentEmployment: null,
    staysAbroad: null,
    electedBodies: null,
    governmentAwards: null,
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
    favouriteTasksOther: null,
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
  selfRatings: [
    { trait: 'Ответственность', score: 5, example: 'Пример' },
    { trait: 'Стрессоустойчивость', score: 4, example: null },
    { trait: 'Обучаемость', score: 5, example: null },
    { trait: 'Коммуникабельность', score: 5, example: null },
    { trait: 'Организованность', score: 4, example: null },
    { trait: 'Лидерство', score: 3, example: null },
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
});

describe('CreateCvApplicationDto', () => {
  it('should_accept_a_fully_answered_questionnaire', () => {
    expect(failures(validPayload())).toEqual([]);
  });

  describe('identity and contacts', () => {
    it.each([
      ['lastName', ''],
      ['firstName', ''],
      ['birthDate', '14.05.2000'],
      ['city', ''],
      ['vacancy', ''],
      ['phone', '0509311322'],
    ])('should_reject_%s_when_%p', (field, value) => {
      expect(failures({ ...validPayload(), [field]: value })).toContain(field);
    });

    it('should_accept_a_spaced_phone_number_and_store_it_canonically', () => {
      const dto = transformed({
        ...validPayload(),
        phone: '+996 509 311 322',
      });
      expect(dto.phone).toBe('+996509311322');
      expect(
        failures({ ...validPayload(), phone: '+996 509 311 322' }),
      ).toEqual([]);
    });

    it('should_turn_blank_optional_text_into_null', () => {
      const dto = transformed({ ...validPayload(), middleName: '   ' });
      expect(dto.middleName).toBeNull();
    });

    it('should_reject_a_field_that_is_not_part_of_the_questionnaire', () => {
      expect(failures({ ...validPayload(), status: 'invited' })).toContain(
        'status',
      );
    });
  });

  describe('personnel-record fields', () => {
    it('should_require_a_gender', () => {
      const payload = validPayload();
      const personal = { ...(payload.personal as Record<string, unknown>) };
      delete personal.gender;
      expect(failures({ ...payload, personal })).toContain('personal.gender');
    });

    it('should_reject_a_gender_outside_the_list', () => {
      expect(
        failures({
          ...validPayload(),
          personal: {
            ...(validPayload().personal as Record<string, unknown>),
            gender: 'other',
          },
        }),
      ).toContain('personal.gender');
    });

    it('should_accept_a_questionnaire_with_every_optional_answer_blank', () => {
      expect(
        failures({
          ...validPayload(),
          personal: { gender: 'male' },
          serviceRecord: {},
        }),
      ).toEqual([]);
    });

    it('should_turn_blank_service_record_answers_into_null', () => {
      const dto = transformed({
        ...validPayload(),
        serviceRecord: { party: '   ', governmentAwards: 'Медаль «Данк»' },
      });
      expect(dto.serviceRecord.party).toBeNull();
      expect(dto.serviceRecord.governmentAwards).toBe('Медаль «Данк»');
    });

    // A missing group would otherwise pass: @ValidateNested has nothing to
    // descend into, and the answers document would be stored without the key.
    it.each(['personal', 'serviceRecord', 'motivation', 'behavioural'])(
      'should_reject_a_missing_%s_group',
      (group) => {
        const payload = validPayload();
        delete payload[group];
        expect(failures(payload)).toContain(group);
      },
    );

    it('should_reject_a_question_that_is_not_part_of_the_section', () => {
      expect(
        failures({
          ...validPayload(),
          serviceRecord: { religion: 'нет' },
        }),
      ).toContain('serviceRecord.religion');
    });
  });

  describe('consent', () => {
    it.each([[false], [undefined], ['true']])(
      'should_reject_consent_%p',
      (value) => {
        expect(failures({ ...validPayload(), consent: value })).toContain(
          'consent',
        );
      },
    );
  });

  describe('tables', () => {
    it.each([['education'], ['languages'], ['experience']])(
      'should_require_at_least_one_%s_row',
      (field) => {
        expect(failures({ ...validPayload(), [field]: [] })).toContain(field);
      },
    );

    it('should_reject_an_education_row_without_an_institution', () => {
      const payload = validPayload();
      const education = payload.education as Record<string, unknown>[];
      expect(
        failures({
          ...payload,
          education: [{ ...education[0], institution: '  ' }],
        }),
      ).toContain('education.0.institution');
    });

    it('should_reject_a_language_level_outside_one_to_five', () => {
      const payload = validPayload();
      const languages = payload.languages as Record<string, unknown>[];
      expect(
        failures({ ...payload, languages: [{ ...languages[0], level: 6 }] }),
      ).toContain('languages.0.level');
    });
  });

  describe('«Ещё учусь» and the end date', () => {
    it('should_accept_a_row_still_studying_without_an_end_date', () => {
      const payload = validPayload();
      const education = payload.education as Record<string, unknown>[];
      expect(
        failures({
          ...payload,
          education: [{ ...education[0], endDate: null, stillStudying: true }],
        }),
      ).toEqual([]);
    });

    it('should_reject_a_finished_row_with_no_end_date', () => {
      const payload = validPayload();
      const education = payload.education as Record<string, unknown>[];
      expect(
        failures({
          ...payload,
          education: [{ ...education[0], endDate: null, stillStudying: false }],
        }),
      ).toContain('education.0.stillStudying');
    });

    it('should_reject_a_row_that_is_still_studying_and_has_an_end_date', () => {
      const payload = validPayload();
      const education = payload.education as Record<string, unknown>[];
      expect(
        failures({
          ...payload,
          education: [
            { ...education[0], endDate: '2022-06-30', stillStudying: true },
          ],
        }),
      ).toContain('education.0.stillStudying');
    });
  });

  describe('family', () => {
    it('should_require_at_least_one_family_member', () => {
      expect(failures({ ...validPayload(), family: [] })).toContain('family');
    });

    it('should_require_a_relation_a_name_and_a_date_of_birth', () => {
      const payload = validPayload();
      const family = payload.family as Record<string, unknown>[];
      const broken = failures({
        ...payload,
        family: [{ ...family[0], relation: '', birthDate: '02.03.1975' }],
      });
      expect(broken).toContain('family.0.relation');
      expect(broken).toContain('family.0.birthDate');
    });

    it('should_not_accept_an_age_from_the_client', () => {
      const payload = validPayload();
      const family = payload.family as Record<string, unknown>[];
      expect(
        failures({ ...payload, family: [{ ...family[0], age: 50 }] }),
      ).toContain('family.0.age');
    });
  });

  describe('relatives with a conviction', () => {
    it.each([['no'], ['yes'], ['unknown']])(
      'should_accept_the_closed_answer_%s',
      (answer) => {
        expect(
          failures({ ...validPayload(), relativesConvicted: answer }),
        ).toEqual([]);
      },
    );

    it('should_reject_a_free_text_answer', () => {
      expect(
        failures({ ...validPayload(), relativesConvicted: 'не знаю' }),
      ).toContain('relativesConvicted');
    });

    it('should_reject_a_missing_answer', () => {
      const payload = validPayload();
      delete payload.relativesConvicted;
      expect(failures(payload)).toContain('relativesConvicted');
    });
  });

  describe('«Другое:» checkbox groups', () => {
    it('should_accept_only_the_other_text_for_favourite_tasks', () => {
      const payload = validPayload();
      expect(
        failures({
          ...payload,
          motivation: {
            ...(payload.motivation as Record<string, unknown>),
            favouriteTasks: [],
            favouriteTasksOther: 'Наставничество',
          },
        }),
      ).toEqual([]);
    });

    it('should_reject_an_empty_group_with_no_other_text', () => {
      const payload = validPayload();
      expect(
        failures({
          ...payload,
          motivation: {
            ...(payload.motivation as Record<string, unknown>),
            favouriteTasks: [],
            favouriteTasksOther: '   ',
          },
        }),
      ).toContain('motivation.favouriteTasks');
    });

    it('should_accept_only_the_other_text_for_dislikes', () => {
      const payload = validPayload();
      expect(
        failures({
          ...payload,
          motivation: {
            ...(payload.motivation as Record<string, unknown>),
            dislikes: [],
            dislikesOther: 'Долгая дорога',
          },
        }),
      ).toEqual([]);
    });

    it('should_reject_empty_dislikes_with_no_other_text', () => {
      const payload = validPayload();
      expect(
        failures({
          ...payload,
          motivation: {
            ...(payload.motivation as Record<string, unknown>),
            dislikes: [],
            dislikesOther: null,
          },
        }),
      ).toContain('motivation.dislikes');
    });
  });

  describe('self ratings', () => {
    it('should_require_every_trait_to_be_scored', () => {
      const payload = validPayload();
      const ratings = payload.selfRatings as Record<string, unknown>[];
      expect(
        failures({ ...payload, selfRatings: ratings.slice(0, 5) }),
      ).toContain('selfRatings');
    });

    it('should_reject_the_same_trait_scored_twice', () => {
      const payload = validPayload();
      const ratings = payload.selfRatings as Record<string, unknown>[];
      expect(
        failures({
          ...payload,
          selfRatings: [...ratings.slice(0, 5), { ...ratings[0], score: 2 }],
        }),
      ).toContain('selfRatings');
    });

    it('should_reject_a_score_outside_one_to_five', () => {
      const payload = validPayload();
      const ratings = payload.selfRatings as Record<string, unknown>[];
      expect(
        failures({
          ...payload,
          selfRatings: [{ ...ratings[0], score: 0 }, ...ratings.slice(1)],
        }),
      ).toContain('selfRatings.0.score');
    });
  });
});
