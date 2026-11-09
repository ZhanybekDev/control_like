import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isRealIsoDate } from './iso-date.constants';
import { todayIsoInAppZone } from './time.constants';

// Раньше 1900 года дата рождения действующего сотрудника — заведомо опечатка.
export const EARLIEST_BIRTH_DATE = '1900-01-01';

export const BIRTH_DATE_MESSAGE =
  'birthDate must be a real date in the form YYYY-MM-DD, not before 1900 and not in the future';

/**
 * Дата рождения целиком: форма «ГГГГ-ММ-ДД», существующая дата, не раньше
 * 1900-01-01 и не позже сегодняшнего дня по часам приложения.
 *
 * ISO-строки сравниваются как строки: при одной длине и порядке «год-месяц-день»
 * лексикографический порядок совпадает с календарным.
 */
export function isAcceptableBirthDate(
  value: string,
  today: string = todayIsoInAppZone(),
): boolean {
  return isRealIsoDate(value) && value >= EARLIEST_BIRTH_DATE && value <= today;
}

export function IsBirthDate(options?: ValidationOptions): PropertyDecorator {
  return (object: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isBirthDate',
      target: object.constructor,
      propertyName: propertyName as string,
      options,
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === 'string' && isAcceptableBirthDate(value),
        defaultMessage: (): string => BIRTH_DATE_MESSAGE,
      },
    });
  };
}
