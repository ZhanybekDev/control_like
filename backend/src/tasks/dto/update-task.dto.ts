import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { TASK_STATUSES } from '../task.entity';
import type { TaskStatus } from '../task.entity';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;

// `@IsOptional()` would skip validation for an explicit `null` as well as for an
// absent field, letting `{"title": null}` through to the database. `ValidateIf`
// on `undefined` alone keeps a field optional while still rejecting null.
const WhenPresent = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== undefined);

// Content fields and `status` are authorized separately (content belongs to the
// owners, status to the assignee or the giver), so they share one DTO but never
// one permission check.
export class UpdateTaskDto {
  @WhenPresent()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title?: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX_DESCRIPTION)
  description?: string;

  // `null` is the only way to clear a deadline, so it is accepted here and
  // nowhere else — an absent field still means "leave it alone".
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsISO8601()
  deadline?: string | null;

  @WhenPresent()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;
}
