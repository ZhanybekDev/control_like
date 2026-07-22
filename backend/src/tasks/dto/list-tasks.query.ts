import { IsIn } from 'class-validator';

export const TASK_BOXES = ['inbox', 'outbox'] as const;

export type TaskBox = (typeof TASK_BOXES)[number];

// `box` is required on purpose. Defaulting an absent or unknown value to inbox
// would silently show the wrong list instead of reporting the bad request.
export class ListTasksQuery {
  @IsIn(TASK_BOXES)
  box: TaskBox;
}
