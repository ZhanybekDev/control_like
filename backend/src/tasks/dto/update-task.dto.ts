import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { TASK_STATUSES } from '../task.entity';
import type { TaskStatus } from '../task.entity';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;

// Content fields and `status` are authorized separately (content belongs to the
// owners, status to the assignee or the giver), so they share one DTO but never
// one permission check.
export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION)
  description?: string;

  @IsOptional()
  @IsISO8601()
  deadline?: string;

  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;
}
