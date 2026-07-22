import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { TrimmedString, WhenPresent } from '../../common/validation';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;

export class CreateTaskDto {
  @IsInt()
  assigneeId: number;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX_DESCRIPTION)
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
