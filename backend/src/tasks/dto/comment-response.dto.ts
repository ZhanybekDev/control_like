import { TaskComment } from '../task-comment.entity';
import { TaskParticipant } from './task-response.dto';

// Same reason as TaskResponse: the raw entity with its author relation would
// hand every participant the author's role and password state.
export interface CommentResponse {
  id: number;
  text: string;
  createdAt: Date;
  author: TaskParticipant;
}

export function toCommentResponse(comment: TaskComment): CommentResponse {
  return {
    id: comment.id,
    text: comment.text,
    createdAt: comment.createdAt,
    author: { id: comment.author.id, username: comment.author.username },
  };
}
