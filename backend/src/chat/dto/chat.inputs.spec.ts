// Метаданные декораторов обычно ставит @nestjs/core при старте; здесь DTO
// проверяется отдельно, поэтому полифил подключается сам.
import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { VALIDATION_PIPE_OPTIONS } from '../../common/validation-pipe.options';
import { ForwardMessagesDto, SendMessageDto } from './chat.inputs';

const UPLOAD = '3f2b8c1e-5d4a-4f6b-9c7d-2e1a0b9c8d7f';

// Ошибки вложенных полей — путём через точку («parts.0.attachmentIds»), чтобы
// тест видел, какое поле отклонено, а не просто «что-то».
const paths = (errors: ValidationError[], prefix = ''): string[] =>
  errors.flatMap((error) => {
    const here = prefix ? `${prefix}.${error.property}` : error.property;
    const children = error.children?.length ? paths(error.children, here) : [];
    return error.constraints ? [here, ...children] : children;
  });

const failures = <T extends object>(
  dto: ClassConstructor<T>,
  payload: Record<string, unknown>,
): string[] =>
  paths(validateSync(plainToInstance(dto, payload), VALIDATION_PIPE_OPTIONS));

describe('список загрузок в DTO чата', () => {
  const send = (attachmentIds: unknown) =>
    failures(SendMessageDto, {
      clientId: '0b6f3c8e-3d1c-4c47-9a36-6a8f4f0e2b11',
      attachmentIds,
    });

  it('should_accept_up_to_ten_uploads_or_none_in_a_message', () => {
    expect(send([UPLOAD])).toEqual([]);
    expect(send([])).toEqual([]);
    expect(send(Array.from({ length: 11 }, () => UPLOAD))).toEqual([
      'attachmentIds',
    ]);
    expect(send(['не-uuid'])).toEqual(['attachmentIds']);
  });

  it('should_require_at_least_one_upload_in_a_part_of_an_album', () => {
    const forward = (attachmentIds: unknown) =>
      failures(ForwardMessagesDto, {
        messageIds: [70],
        peerCabinetIds: [3],
        parts: [{ messageId: 70, attachmentIds }],
      });
    expect(forward([UPLOAD])).toEqual([]);
    expect(forward([])).toEqual(['parts.0.attachmentIds']);
    expect(forward(['не-uuid'])).toEqual(['parts.0.attachmentIds']);
  });
});
