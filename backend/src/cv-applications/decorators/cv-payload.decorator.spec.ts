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
  email: 'name@mail.com',
  vacancy: 'Специалист контакт-центра',
  shift: 'Дневная',
  minSalary: 30000,
  desiredSalary: 45000,
  availableFrom: '2026-09-01',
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
      achievements: 'Оценка 4,8/5',
      leaveReason: 'Переезд',
    },
  ],
  motivation: {
    attraction: 'Интересные задачи',
    favouriteTasks: ['Работа с клиентами'],
    favouriteTasksOther: null,
    plans: 'Расти до супервайзера',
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
  priorities: [
    'Психологический климат',
    'Сложность задач',
    'Интенсивность работы',
    'Самостоятельность',
    'Стабильность и надёжность',
    'Престиж компании',
    'Близость к дому / графику учёбы',
    'Новый опыт и знания',
    'Деньги',
    'Карьера',
  ].map((item, index) => ({ item, rank: index + 1 })),
  dislikes: ['Низкая зарплата'],
  dislikesOther: null,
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

  it('should_reject_a_priority_rank_used_twice', () => {
    const payload = validPayload();
    const priorities = payload.priorities as { item: string; rank: number }[];
    expect(() =>
      validateCvPayload({
        ...payload,
        priorities: [
          { ...priorities[0], rank: priorities[1].rank },
          ...priorities.slice(1),
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('should_report_the_offending_fields_by_name', () => {
    try {
      validateCvPayload({ ...validPayload(), email: 'nope' });
      fail('expected a BadRequestException');
    } catch (error) {
      const response = (error as BadRequestException).getResponse() as {
        message: string[];
      };
      expect(response.message.join(' ')).toContain('email');
    }
  });
});
