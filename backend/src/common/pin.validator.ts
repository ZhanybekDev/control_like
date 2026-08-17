import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import {
  PIN_FORMAT_MESSAGE,
  parsePin,
  pinProblemMessage,
} from './pin.constants';

/**
 * Validates a ПИН as a whole: fourteen digits, a leading 1 or 2, and digits 2-9
 * forming a real date of birth. The message names the part that failed, so a
 * rejected registration says which half of the number to fix.
 */
export function IsPinWithBirthDate(
  options?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isPinWithBirthDate',
      target: object.constructor,
      propertyName: propertyName as string,
      options,
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === 'string' && parsePin(value).ok,
        defaultMessage: (args: ValidationArguments): string => {
          if (typeof args.value !== 'string') return PIN_FORMAT_MESSAGE;
          const parsed = parsePin(args.value);
          return parsed.ok
            ? PIN_FORMAT_MESSAGE
            : pinProblemMessage(parsed.problem);
        },
      },
    });
  };
}
