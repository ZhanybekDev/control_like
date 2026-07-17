// Date of birth ("Дата рождения") in ISO date-only form "YYYY-MM-DD", as emitted
// by a native <input type="date">. Stored as a string.
export const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const BIRTH_DATE_FORMAT_MESSAGE =
  'birthDate must be an ISO date in the form YYYY-MM-DD';

// Trims surrounding whitespace. class-transformer @Transform callback.
export const normalizeBirthDate = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
