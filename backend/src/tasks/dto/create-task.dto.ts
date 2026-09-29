import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { TrimmedString, WhenPresent } from '../../common/validation';

export const MAX_TASK_TITLE = 200;
export const MAX_TASK_DESCRIPTION = 5000;

export class CreateTaskDto {
  @IsInt()
  assigneeId: number;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TASK_TITLE)
  title: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX_TASK_DESCRIPTION)
  description?: string;

  @WhenPresent()
  @IsISO8601()
  deadline?: string;

  // Set only by the «мне выдали задание» flow, where the actor records a task
  // somebody else gave them. Rejected unless the actor is also the assignee.
  @WhenPresent()
  @IsInt()
  assignedById?: number;
}
