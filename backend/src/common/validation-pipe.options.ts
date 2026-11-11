import type { ValidationPipeOptions } from '@nestjs/common';

// The validation contract for every request body in the app.
//
// `forbidNonWhitelisted` is the security-relevant half: an unknown field is a
// 400, not something quietly dropped, so a payload can never smuggle a column
// the DTO does not declare.
//
// Shared rather than written twice: the global pipe in main.ts and the specs
// that rebuild the same pipe must validate identically. Two literals would drift.
export const VALIDATION_PIPE_OPTIONS: ValidationPipeOptions = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
};
