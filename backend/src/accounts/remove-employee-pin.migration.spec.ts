import { RemoveEmployeePin1793400000000 } from '../migrations/1793400000000-RemoveEmployeePin';

const TODAY = new Date('2026-11-08T00:00:00Z');
const birthDateOf = (pin: string): string | null =>
  RemoveEmployeePin1793400000000.birthDateOfLegacyPin(pin, TODAY);

// Миграция переносит дату рождения из настоящего ПИНа в пустую `birthDate`
// перед удалением колонки — правило разбора проверяется здесь, а не в папке
// миграций: файл оттуда CLI подхватил бы как миграцию.
describe('RemoveEmployeePin1793400000000.birthDateOfLegacyPin', () => {
  it('should_read_the_birth_date_out_of_a_genuine_pin', () => {
    expect(birthDateOf('20910200300383')).toBe('2003-10-09');
    expect(birthDateOf('11506199012345')).toBe('1990-06-15');
  });

  it.each([
    ['23102200300383', '31 февраля'],
    ['20101189912345', '1899 год'],
    ['20101209912345', 'будущее'],
    ['00996509311322', 'временный ПИН из номера'],
    ['30910200300383', 'первая цифра 3'],
    ['2091020030038', '13 цифр'],
  ])('should_skip_%s_(%s)', (pin) => {
    expect(birthDateOf(pin)).toBeNull();
  });
});
