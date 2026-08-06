import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { parseCvPayload, validateCvPayload } from './cv-payload.decorator';

// A complete, valid questionnaire body (photo travels as a separate part).
const validPayload = (): Record<string, unknown> => ({
  lastName: 'Иванова',
  firstName: 'Айгерим',
  middleName: 'Бакытовна',
  birthDate: '2000-05-14',
  city: 'Бишкек',
  district: 'Аламедин-1',
  phone: '+996 509 311 322',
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
    professionalDevelopment: null,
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
      achievements: 'Оценка 4,8/5',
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
    'Ответственность',
    'Стрессоустойчивость',
    'Обучаемость',
    'Коммуникабельность',
    'Организованность',
    'Лидерство',
  ].map((trait) => ({ trait, score: 4, example: null })),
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

describe('parseCvPayload', () => {
  it('should_parse_the_multipart_payload_part', () => {
    expect(parseCvPayload('{"lastName":"Иванова"}')).toEqual({
      lastName: 'Иванова',
    });
  });

  it('should_reject_malformed_json_instead_of_substituting_an_empty_object', () => {
    expect(() => parseCvPayload('{oops')).toThrow(BadRequestException);
  });

  it.each([[undefined], [null], [42]])(
    'should_reject_a_missing_payload_part_(%p)',
    (value) => {
      expect(() => parseCvPayload(value)).toThrow(BadRequestException);
    },
  );

  it.each([['"just a string"'], ['[1,2]'], ['null']])(
    'should_reject_json_that_is_not_an_object_(%s)',
    (raw) => {
      expect(() => parseCvPayload(raw)).toThrow(BadRequestException);
    },
  );
});

// This endpoint is the app's only unauthenticated write, and the validation is
// wired by hand precisely because the declarative route silently did nothing.
// These tests are what stop that regressing.
describe('validateCvPayload', () => {
  it('should_accept_a_fully_answered_questionnaire', () => {
    expect(() => validateCvPayload(validPayload())).not.toThrow();
  });

  it('should_canonicalise_the_phone_number', () => {
    expect(validateCvPayload(validPayload()).phone).toBe('+996509311322');
  });

  it('should_reject_a_field_the_questionnaire_does_not_declare', () => {
    expect(() =>
      validateCvPayload({ ...validPayload(), status: 'invited' }),
    ).toThrow(BadRequestException);
  });

  it('should_reject_an_almost_empty_body', () => {
    expect(() => validateCvPayload({ lastName: 'X' })).toThrow(
      BadRequestException,
    );
  });

  it('should_reject_an_unticked_consent', () => {
    expect(() =>
      validateCvPayload({ ...validPayload(), consent: false }),
    ).toThrow(BadRequestException);
  });

  it('should_reject_a_free_text_answer_about_relatives', () => {
    expect(() =>
      validateCvPayload({ ...validPayload(), relativesConvicted: 'не знаю' }),
    ).toThrow(BadRequestException);
  });

  it('should_reject_a_family_member_with_no_date_of_birth', () => {
    const payload = validPayload();
    const family = payload.family as Record<string, unknown>[];
    expect(() =>
      validateCvPayload({
        ...payload,
        family: [{ ...family[0], birthDate: '' }],
      }),
    ).toThrow(BadRequestException);
  });

  it('should_report_the_offending_fields_by_name', () => {
    try {
      validateCvPayload({ ...validPayload(), phone: 'nope' });
      fail('expected a BadRequestException');
    } catch (error) {
      const response = (error as BadRequestException).getResponse() as {
        message: string[];
      };
      expect(response.message.join(' ')).toContain('phone');
    }
  });
});
