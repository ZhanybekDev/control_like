import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { VALIDATION_PIPE_OPTIONS } from '../../common/validation-pipe.options';
import { CreateCvApplicationDto } from '../dto/create-cv-application.dto';

// The questionnaire arrives as multipart/form-data — a `photo` file part plus a
// `payload` part holding the answers as a JSON string. Multipart carries no
// types, so the JSON must be parsed and validated before it can be trusted.
//
// Both steps happen here, explicitly, rather than through the pipe machinery.
// Two framework details make the declarative route silently do nothing on this
// endpoint, and "silently" is unacceptable for the only unauthenticated write
// in the app:
//   1. the global ValidationPipe runs BEFORE param-level pipes, so a parsing
//      pipe never sees the value — the DTO gets applied to the raw string;
//   2. a custom decorator's parameter carries no metatype, and its first
//      argument is `data`, not a pipe, so an attached ValidationPipe is skipped.
// Doing it in the open costs a few lines and is covered by unit tests.

export function parseCvPayload(raw: unknown): unknown {
  if (typeof raw !== 'string') {
    throw new BadRequestException(
      'payload is required and must be a JSON string',
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Explicit failure, never a silently substituted empty object.
    throw new BadRequestException('payload is not valid JSON');
  }
  // A bare string or array would reach the DTO as an object-shaped nothing and
  // surface as "every field is missing", which hides the real cause.
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new BadRequestException('payload must be a JSON object');
  }
  return parsed;
}

// Flattens nested errors into the same flat string list ValidationPipe produces,
// so clients see one error shape across the whole API.
function messagesOf(errors: ValidationError[]): string[] {
  return errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}),
    ...messagesOf(error.children ?? []),
  ]);
}

// Applies the DTO — the security boundary for this public endpoint. Uses the
// same contract as the global pipe, so an unknown field is a 400 rather than
// something quietly dropped.
export function validateCvPayload(parsed: unknown): CreateCvApplicationDto {
  const dto = plainToInstance(CreateCvApplicationDto, parsed);
  const errors = validateSync(dto, VALIDATION_PIPE_OPTIONS);
  if (errors.length > 0) {
    throw new BadRequestException(messagesOf(errors));
  }
  return dto;
}

export const CvPayload = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CreateCvApplicationDto => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ body?: Record<string, unknown> }>();
    return validateCvPayload(parseCvPayload(request.body?.payload));
  },
);
