import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsRelations, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { UsersService } from '../users/users.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { TaskBox } from './dto/list-tasks.query';
import { Task } from './task.entity';

// Loaded on every read so the response mapper always has its participants,
// in one query rather than a lookup per participant.
const PARTICIPANT_RELATIONS: FindOptionsRelations<Task> = {
  assignee: true,
  createdBy: true,
  assignedBy: true,
};

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly tasks: Repository<Task>,
    private readonly users: UsersService,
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
    // Naming somebody else as the giver is only meaningful when recording a
    // task given to yourself. Without this, a user could invent a task between
    // two other people and land it in a stranger's outbox.
    if (dto.assignedById !== undefined && dto.assignedById !== actor.id) {
      if (dto.assigneeId !== actor.id) {
        throw new BadRequestException(
          'Указать выдавшего можно только для задания, выданного вам',
        );
      }
      await this.assertUserExists(dto.assignedById);
    }
    await this.assertUserExists(dto.assigneeId);

    const task = this.tasks.create({
      title: dto.title,
      description: dto.description ?? '',
      deadline: dto.deadline ? new Date(dto.deadline) : null,
      assigneeId: dto.assigneeId,
      createdById: actor.id,
      // Write-time default in exactly one place: whoever creates a task is its
      // giver unless they are recording one that was given to them.
      assignedById: dto.assignedById ?? actor.id,
    });
    const saved = await this.tasks.save(task);

    return this.getWithParticipants(saved.id);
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
