import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;

export class CreateTaskDto {
  @IsInt()
  assigneeId: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION)
  description?: string;

  @IsOptional()
  @IsISO8601()
  deadline?: string;

  // Set only by the «мне выдали задание» flow, where the actor records a task
  // somebody else gave them. Rejected unless the actor is also the assignee.
  @IsOptional()
  @IsInt()
  assignedById?: number;
}
