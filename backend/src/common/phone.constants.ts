// Kyrgyzstan phone numbers in canonical form: "+996" followed by 9 digits,
// e.g. +996509311322.
export const KYRGYZSTAN_PHONE_REGEX = /^\+996\d{9}$/;

export const PHONE_FORMAT_MESSAGE =
  'phone must be in the format +996XXXXXXXXX (+996 followed by 9 digits)';

// Strips spaces, dashes and parentheses so "+996 509 311 322" is accepted and
// stored in canonical form. Used as a class-transformer @Transform callback.
export const normalizePhone = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replace(/[\s()-]/g, '') : value;
