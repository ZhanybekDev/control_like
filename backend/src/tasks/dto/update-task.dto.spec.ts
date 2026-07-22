import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTaskDto } from './update-task.dto';

// These guard the gap between "optional" and "nullable": class-validator's
// @IsOptional() skips validation for an explicit null as well as an absent
// field, which would let `{"title": null}` reach the database.
async function errorsFor(payload: object): Promise<string[]> {
  const dto = plainToInstance(UpdateTaskDto, payload);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('UpdateTaskDto', () => {
  it('should_accept_an_absent_field', async () => {
    expect(await errorsFor({ status: 'В работе' })).toEqual([]);
  });

  it('should_accept_null_deadline_as_an_explicit_clear', async () => {
    expect(await errorsFor({ deadline: null })).toEqual([]);
  });

  it('should_reject_a_non_iso_deadline', async () => {
    expect(await errorsFor({ deadline: 'завтра' })).toEqual(['deadline']);
  });

  it('should_reject_null_title', async () => {
    expect(await errorsFor({ title: null })).toEqual(['title']);
  });

  it('should_reject_null_status', async () => {
    expect(await errorsFor({ status: null })).toEqual(['status']);
  });

  it('should_reject_null_description', async () => {
    expect(await errorsFor({ description: null })).toEqual(['description']);
  });

  it('should_reject_an_unknown_status', async () => {
    expect(await errorsFor({ status: 'Отменено' })).toEqual(['status']);
  });

  it('should_reject_an_empty_title', async () => {
    expect(await errorsFor({ title: '' })).toEqual(['title']);
  });

  it('should_reject_a_whitespace_only_title', async () => {
    // Without the trim, @IsNotEmpty() accepts '   ' and the task ends up
    // nameless in every list.
    expect(await errorsFor({ title: '   ' })).toEqual(['title']);
  });
});
