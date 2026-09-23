import { LANGUAGES } from '../common/language.constants';
import { nudgeText } from './nudge-texts';

const INPUT = {
  recipientName: 'Зам Замов',
  senderName: 'Директор Директоров',
  done: 34,
  total: 40,
};

describe('nudgeText', () => {
  it.each(LANGUAGES)(
    'should_name_both_people_and_both_numbers_in_%s',
    (language) => {
      const text = nudgeText(language)(INPUT);

      expect(text).toContain(INPUT.recipientName);
      expect(text).toContain(INPUT.senderName);
      expect(text).toContain('34');
      expect(text).toContain('40');
    },
  );

  // Незнакомый язык — русский: это исходный текст, а не заглушка. Старые
  // карточки могли не знать про язык вовсе.
  it.each([null, undefined, 'en', ''])(
    'should_speak_russian_when_the_language_is_%p',
    (language) => {
      expect(nudgeText(language)(INPUT)).toBe(nudgeText('ru')(INPUT));
    },
  );

  // Совпадение строка-в-строку означало бы непереведённый текст — ровно та же
  // проверка, что стоит на каталогах интерфейса (frontend locales.test.ts).
  it('should_not_leave_the_kyrgyz_text_equal_to_the_russian_one', () => {
    expect(nudgeText('ky')(INPUT)).not.toBe(nudgeText('ru')(INPUT));
  });
});
