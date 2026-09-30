import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, FindOptionsRelations, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  TASK_REMOVED,
  TASK_STATUS_CHANGED,
  TASK_UPDATED,
  type TaskChangedEvent,
  type TaskStatusChangedEvent,
} from '../common/domain-events';
import { UsersService } from '../users/users.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { TaskBox } from './dto/list-tasks.query';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskComment } from './task-comment.entity';
import { Task, TaskStatus } from './task.entity';

// Loaded on every read so the response mapper always has its participants,
// in one query rather than a lookup per participant.
const PARTICIPANT_RELATIONS: FindOptionsRelations<Task> = {
  assignee: true,
  createdBy: true,
  assignedBy: true,
};

/**
 * Owners are the two sides that decided the task exists: whoever entered it and
 * whoever is named as its giver. In «я выдаю» they are the same person; in «мне
 * выдали» the person who typed it in keeps the right to fix or delete it.
 * The assignee, if they are neither, only moves the status.
 */
function isOwner(task: Task, actorId: number): boolean {
  return task.createdById === actorId || task.assignedById === actorId;
}

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly tasks: Repository<Task>,
    @InjectRepository(TaskComment)
    private readonly comments: Repository<TaskComment>,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Inbox is what the actor has to do, outbox is what the actor handed out.
   * Both are plain equalities because `assignedById` is NOT NULL — the giver is
   * always written explicitly at creation.
   */
  list(actor: AuthenticatedUser, box: TaskBox): Promise<Task[]> {
    const where =
      box === 'inbox' ? { assigneeId: actor.id } : { assignedById: actor.id };

    return this.tasks.find({
      where,
      relations: PARTICIPANT_RELATIONS,
      order: { createdAt: 'DESC' },
    });
  }

  async create(actor: AuthenticatedUser, dto: CreateTaskDto): Promise<Task> {
    const saved = await this.insert(this.tasks.manager, actor.id, dto);
    return this.getWithParticipants(saved.id);
  }

  /**
   * Validation and write of a new task inside the caller's transaction — the
   * chat creates a task and its card in the thread atomically, so a failed
   * card never leaves an orphan task behind (and vice versa).
   */
  async insert(
    manager: EntityManager,
    actorId: number,
    dto: CreateTaskDto,
  ): Promise<Task> {
    // Naming somebody else as the giver is only meaningful when recording a
    // task given to yourself. Without this, a user could invent a task between
    // two other people and land it in a stranger's outbox.
    if (dto.assignedById !== undefined && dto.assignedById !== actorId) {
      if (dto.assigneeId !== actorId) {
        throw new BadRequestException(
          'Указать выдавшего можно только для задания, выданного вам',
        );
      }
      await this.assertUserExists(dto.assignedById);
    }
    await this.assertUserExists(dto.assigneeId);

    const task = manager.create(Task, {
      title: dto.title,
      description: dto.description ?? '',
      deadline: dto.deadline ? new Date(dto.deadline) : null,
      assigneeId: dto.assigneeId,
      createdById: actorId,
      // Write-time default in exactly one place: whoever creates a task is its
      // giver unless they are recording one that was given to them.
      assignedById: dto.assignedById ?? actorId,
    });
    return manager.save(task);
  }

  async findOne(actor: AuthenticatedUser, id: number): Promise<Task> {
    const task = await this.getWithParticipants(id);
    this.assertParticipant(task, actor);
    return task;
  }

  /**
   * Content and status travel in one PATCH but are authorized separately:
   * content belongs to the owners, status to the assignee (or the giver, for
   * acceptance). A payload touching both is checked against both, so a request
   * either fully applies or fully fails — nothing is silently dropped.
   */
  async update(
    actor: AuthenticatedUser,
    id: number,
    dto: UpdateTaskDto,
  ): Promise<Task> {
    const task = await this.getWithParticipants(id);
    this.assertParticipant(task, actor);

    const touchesContent =
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.deadline !== undefined;
    if (!touchesContent && dto.status === undefined) {
      throw new BadRequestException('Нечего обновлять');
    }

    // An accepted task is closed: neither its content nor its status moves
    // again. Deleting it stays possible for an owner.
    if (task.status === 'Принято') {
      throw new ForbiddenException('Задание уже принято');
    }

    if (touchesContent && !isOwner(task, actor.id)) {
      throw new ForbiddenException('Изменить задание может только выдавший');
    }
    if (dto.status !== undefined) {
      this.assertStatusChange(task, actor, dto.status);
    }

    if (dto.title !== undefined) task.title = dto.title;
    if (dto.description !== undefined) task.description = dto.description;
    if (dto.deadline !== undefined) {
      // An explicit null clears the deadline; anything else is a validated
      // ISO-8601 string.
      task.deadline = dto.deadline === null ? null : new Date(dto.deadline);
    }
    const previousStatus = task.status;
    if (dto.status !== undefined) task.status = dto.status;

    await this.tasks.save(task);

    // Cards of this task in chat threads follow it; the chat listens, the task
    // board does not know threads exist.
    if (touchesContent) {
      this.events.emit(TASK_UPDATED, { taskId: id } satisfies TaskChangedEvent);
    }
    if (task.status !== previousStatus) {
      this.events.emit(TASK_STATUS_CHANGED, {
        taskId: id,
        actorId: actor.id,
        previousStatus,
        status: task.status,
      } satisfies TaskStatusChangedEvent);
    }
    return this.getWithParticipants(id);
  }

  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    const task = await this.getWithParticipants(id);
    if (!isOwner(task, actor.id)) {
      throw new ForbiddenException('Удалить задание может только выдавший');
    }
    await this.tasks.delete(id);
    this.events.emit(TASK_REMOVED, { taskId: id } satisfies TaskChangedEvent);
  }

  /**
   * Discussion stays open on an accepted task: the task is frozen for edits,
   * not for talking about what happened.
   */
  async listComments(
    actor: AuthenticatedUser,
    taskId: number,
  ): Promise<TaskComment[]> {
    const task = await this.getWithParticipants(taskId);
    this.assertParticipant(task, actor);

    return this.comments.find({
      where: { taskId },
      relations: { author: true },
      order: { createdAt: 'ASC' },
    });
  }

  async addComment(
    actor: AuthenticatedUser,
    taskId: number,
    dto: CreateCommentDto,
  ): Promise<TaskComment> {
    const task = await this.getWithParticipants(taskId);
    this.assertParticipant(task, actor);

    const saved = await this.comments.save(
      this.comments.create({ taskId, authorId: actor.id, text: dto.text }),
    );
    return this.getCommentWithAuthor(saved.id);
  }

  async removeComment(
    actor: AuthenticatedUser,
    taskId: number,
    commentId: number,
  ): Promise<void> {
    const comment = await this.comments.findOne({ where: { id: commentId } });
    // Scoping by taskId as well stops a participant of one task from deleting a
    // comment that belongs to another by guessing its id.
    if (!comment || comment.taskId !== taskId) {
      throw new NotFoundException(`Комментарий #${commentId} не найден`);
    }
    if (comment.authorId !== actor.id) {
      throw new ForbiddenException('Удалить можно только свой комментарий');
    }
    await this.comments.delete(commentId);
  }

  private async getCommentWithAuthor(id: number): Promise<TaskComment> {
    const comment = await this.comments.findOne({
      where: { id },
      relations: { author: true },
    });
    if (!comment) {
      throw new NotFoundException(`Комментарий #${id} не найден`);
    }
    return comment;
  }

  private assertStatusChange(
    task: Task,
    actor: AuthenticatedUser,
    next: TaskStatus,
  ): void {
    if (next === 'Принято') {
      // Checked before the giver test so somebody accepting too early gets the
      // reason rather than a permissions message.
      if (task.status !== 'Выполнено') {
        throw new ForbiddenException(
          'Принять можно только выполненное задание',
        );
      }
      if (task.assignedById !== actor.id) {
        throw new ForbiddenException('Принять задание может только выдавший');
      }
      return;
    }

    // The three open statuses form a free set: the assignee may move between
    // them in any direction, including correcting a premature «Выполнено».
    if (task.assigneeId !== actor.id) {
      throw new ForbiddenException('Статус меняет исполнитель');
    }
  }

  private assertParticipant(task: Task, actor: AuthenticatedUser): void {
    const participates =
      task.assigneeId === actor.id ||
      task.createdById === actor.id ||
      task.assignedById === actor.id;
    if (!participates) {
      throw new ForbiddenException('Нет доступа к этому заданию');
    }
  }

  // Checking up front turns a foreign-key violation (a raw 23503 surfacing as a
  // 500) into a 404 that names the problem.
  private async assertUserExists(id: number): Promise<void> {
    const user = await this.users.findById(id);
    if (!user) {
      throw new NotFoundException(`Пользователь #${id} не найден`);
    }
  }

  private async getWithParticipants(id: number): Promise<Task> {
    const task = await this.tasks.findOne({
      where: { id },
      relations: PARTICIPANT_RELATIONS,
    });
    if (!task) {
      throw new NotFoundException(`Задание #${id} не найдено`);
    }
    return task;
  }
}
