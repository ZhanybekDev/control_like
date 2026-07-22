import { User } from '../../users/entities/user.entity';
import { Task, TaskStatus } from '../task.entity';

// Participants are reduced to what the board displays. The raw User carries
// `role` and `mustChangePassword`, which must not reach the other participants.
export interface TaskParticipant {
  id: number;
  username: string;
}

export interface TaskResponse {
  id: number;
  title: string;
  description: string;
  deadline: Date | null;
  status: TaskStatus;
  createdAt: Date;
  updatedAt: Date;
  assignee: TaskParticipant;
  createdBy: TaskParticipant;
  assignedBy: TaskParticipant;
}

function toParticipant(user: User): TaskParticipant {
  return { id: user.id, username: user.username };
}

export function toTaskResponse(task: Task): TaskResponse {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    deadline: task.deadline,
    status: task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    assignee: toParticipant(task.assignee),
    createdBy: toParticipant(task.createdBy),
    assignedBy: toParticipant(task.assignedBy),
  };
}
