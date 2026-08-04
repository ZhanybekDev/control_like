import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

// A checkbox group whose «Другое:» row carries free text: the group counts as
// answered when either a fixed option is ticked or the other-text is filled.
// Checking only the array would reject a candidate who answered solely
// «Другое», which the form allows.
export function ArrayNotEmptyUnless(
  siblingProperty: string,
  options?: ValidationOptions,
) {
  return function (target: object, propertyName: string): void {
    registerDecorator({
      name: 'arrayNotEmptyUnless',
      target: target.constructor,
      propertyName,
      constraints: [siblingProperty],
      options,
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          if (Array.isArray(value) && value.length > 0) return true;
          const [sibling] = args.constraints as [string];
          const other = (args.object as Record<string, unknown>)[sibling];
          return typeof other === 'string' && other.trim().length > 0;
        },
        defaultMessage(args: ValidationArguments): string {
          const [sibling] = args.constraints as [string];
          return `${args.property} must not be empty unless ${sibling} is filled`;
        },
      },
    });
  };
}

// «Ещё учусь» and an end date are two encodings of the same fact. Accepting
// both at once, or neither, would leave the admin view unable to say whether
// the studies are finished — so the pair is validated, not guessed at read time.
//
// Declared on `stillStudying` rather than on `endDate`: the end date is
// conditionally optional, and @IsOptional/@ValidateIf would skip this check on
// exactly the null it exists to catch. `stillStudying` is always present.
export function EndDateAgreesWithStillStudying(options?: ValidationOptions) {
  return function (target: object, propertyName: string): void {
    registerDecorator({
      name: 'endDateAgreesWithStillStudying',
      target: target.constructor,
      propertyName,
      options,
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const { endDate } = args.object as { endDate?: unknown };
          const hasEndDate = typeof endDate === 'string' && endDate.length > 0;
          return value === true ? !hasEndDate : hasEndDate;
        },
        defaultMessage(): string {
          return 'endDate is required unless stillStudying is true, and must be absent when it is';
        },
      },
    });
  };
}
