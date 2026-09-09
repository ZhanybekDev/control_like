import * as ru from '../../kpd/kpd.texts';
import * as ky from './kpd.ky';
import { kpdTexts } from './kpd-texts';

/**
 * Наборы обязаны совпадать по составу.
 *
 * Русский правят, когда меняется смысл, а кыргызский переносят руками — и
 * забытая строка молча превращается в `undefined` в сообщении бота. Тест ловит
 * именно это: не качество перевода, а его наличие.
 */
describe('тексты КПД на двух языках', () => {
  it('в кыргызском наборе есть всё, что в русском', () => {
    expect(Object.keys(ky).sort()).toEqual(Object.keys(ru).sort());
  });

  it('одинаковые ключи имеют одинаковый вид — строка или функция', () => {
    for (const key of Object.keys(ru) as (keyof typeof ru)[]) {
      expect(typeof ky[key]).toBe(typeof ru[key]);
    }
  });

  // Кыргызский текст, оставшийся русским, — признак незавершённого переноса.
  it('переведённые строки отличаются от русских', () => {
    const same = (Object.keys(ru) as (keyof typeof ru)[]).filter(
      (key) => typeof ru[key] === 'string' && ru[key] === ky[key],
    );
    expect(same).toEqual([]);
  });

  it('незнакомый язык и пустое значение дают русский набор', () => {
    expect(kpdTexts(null).BOT_REPORT_SAVED).toBe(ru.BOT_REPORT_SAVED);
    expect(kpdTexts('de').BOT_REPORT_SAVED).toBe(ru.BOT_REPORT_SAVED);
    expect(kpdTexts('ky').BOT_REPORT_SAVED).toBe(ky.BOT_REPORT_SAVED);
  });
});
