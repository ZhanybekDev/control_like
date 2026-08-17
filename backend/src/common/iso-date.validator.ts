import { registerDecorator, type ValidationOptions } from 'class-validator';
import { ISO_DATE_FORMAT_MESSAGE, isRealIsoDate } from './iso-date.constants';

/**
 * Проверяет календарную дату целиком: и форму «ГГГГ-ММ-ДД», и то, что такая дата
 * существует. `@Matches(ISO_DATE_REGEX)` пропустил бы 31 февраля, а дальше
 * арифметика над ней молча сдвинулась бы на несколько дней.
 */
export function IsIsoDate(options?: ValidationOptions): PropertyDecorator {
  return (object: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isIsoDate',
      target: object.constructor,
      propertyName: propertyName as string,
      options,
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === 'string' && isRealIsoDate(value),
        defaultMessage: (): string => ISO_DATE_FORMAT_MESSAGE,
      },
    });
  };
}
