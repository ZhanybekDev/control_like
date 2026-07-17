// Kyrgyzstan personal identification number (ПИН): exactly 14 digits.
export const PIN_REGEX = /^\d{14}$/;

export const PIN_FORMAT_MESSAGE = 'pin must contain exactly 14 digits';

// Strips whitespace so "1234 5678 9012 34" is accepted and stored as digits.
// Used as a class-transformer @Transform callback.
export const normalizePin = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replace(/\s/g, '') : value;
