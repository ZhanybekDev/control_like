import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';

/**
 * `@IsOptional()` skips validation for an explicit `null` as well as for an
 * absent field, so `{"title": null}` would reach the database unchecked. This
 * keeps a field optional while still validating any value that is present.
 */
export const WhenPresent = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== undefined);

/**
 * Trims before validation, so whitespace-only text fails `@IsNotEmpty()` rather
 * than being stored as a blank title or comment.
 */
export const TrimmedString = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
