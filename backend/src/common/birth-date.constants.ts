import { ISO_DATE_REGEX } from './iso-date.constants';

// Date of birth ("Дата рождения") in ISO date-only form "YYYY-MM-DD", as emitted
// by a native <input type="date">. Stored as a string.
//
// Форма даты — одна на проект (`iso-date.constants`): второй такой же литерал
// рядом означал бы, что однажды их поправят по-разному.
export const BIRTH_DATE_REGEX = ISO_DATE_REGEX;

export const BIRTH_DATE_FORMAT_MESSAGE =
  'birthDate must be an ISO date in the form YYYY-MM-DD';

// Trims surrounding whitespace. class-transformer @Transform callback.
export const normalizeBirthDate = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
