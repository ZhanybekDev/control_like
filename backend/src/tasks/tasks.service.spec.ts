import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { toTaskResponse } from './dto/task-response.dto';
import { Task } from './task.entity';
import { TasksService } from './tasks.service';

const ANNA: AuthenticatedUser = {
  id: 1,
  username: 'anna',
  role: 'user',
  mustChangePassword: false,
};
const IVAN_ID = 2;

function userRow(id: number, username: string): User {
  return {
    id,
    username,
    passwordHash: 'hash',
    role: 'user',
    mustChangePassword: true,
    createdAt: new Date('2026-07-01T00:00:00Z'),
    updatedAt: new Date('2026-07-01T00:00:00Z'),
  };
}

describe('TasksService', () => {
  let service: TasksService;

  const repo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<Task>) => data as Task),
    save: jest.fn((task: Task) => Promise.resolve({ ...task, id: 10 })),
  };
  const users = {
    findById: jest.fn((id: number) =>
      Promise.resolve(
        id === ANNA.id || id === IVAN_ID ? userRow(id, 'x') : null,
      ),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getRepositoryToken(Task), useValue: repo },
        { provide: UsersService, useValue: users },
      ],
    }).compile();
    service = module.get(TasksService);
    repo.findOne.mockResolvedValue({ id: 10 });
  });

  describe('list', () => {
    it('should_filter_by_assignee_when_box_is_inbox', async () => {
      repo.find.mockResolvedValue([]);
      await service.list(ANNA, 'inbox');
      expect(repo.find).toHaveBeenCalledWith({
        where: { assigneeId: ANNA.id },
        relations: { assignee: true, createdBy: true, assignedBy: true },
        order: { createdAt: 'DESC' },
      });
    });

    it('should_filter_by_giver_when_box_is_outbox', async () => {
      repo.find.mockResolvedValue([]);
      await service.list(ANNA, 'outbox');
      expect(repo.find).toHaveBeenCalledWith({
        where: { assignedById: ANNA.id },
        relations: { assignee: true, createdBy: true, assignedBy: true },
        order: { createdAt: 'DESC' },
      });
    });

    it('should_load_participants_in_one_query', async () => {
      repo.find.mockResolvedValue([]);
      await service.list(ANNA, 'inbox');
      expect(repo.find).toHaveBeenCalledTimes(1);
      expect(users.findById).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('should_make_the_creator_the_giver_when_assigning_to_someone_else', async () => {
      await service.create(ANNA, { assigneeId: IVAN_ID, title: 'Отчёт' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          assigneeId: IVAN_ID,
          createdById: ANNA.id,
          assignedById: ANNA.id,
        }),
      );
    });

    it('should_store_the_named_giver_when_recording_a_task_given_to_me', async () => {
      await service.create(ANNA, {
        assigneeId: ANNA.id,
        assignedById: IVAN_ID,
        title: 'Позвонить клиенту',
      });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          assigneeId: ANNA.id,
          createdById: ANNA.id,
          assignedById: IVAN_ID,
        }),
      );
    });

    it('should_reject_naming_a_giver_for_someone_elses_task', async () => {
      await expect(
        service.create(ANNA, {
          assigneeId: IVAN_ID,
          assignedById: IVAN_ID,
          title: 'Чужое задание',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_404_when_the_assignee_does_not_exist', async () => {
      await expect(
        service.create(ANNA, { assigneeId: 999, title: 'В никуда' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_404_when_the_named_giver_does_not_exist', async () => {
      await expect(
        service.create(ANNA, {
          assigneeId: ANNA.id,
          assignedById: 999,
          title: 'От призрака',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_default_description_to_empty_and_deadline_to_null', async () => {
      await service.create(ANNA, { assigneeId: IVAN_ID, title: 'Без деталей' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ description: '', deadline: null }),
      );
    });
  });

  describe('toTaskResponse', () => {
    it('should_expose_only_id_and_username_for_participants', () => {
      const anna = userRow(1, 'anna');
      const ivan = userRow(2, 'ivan');
      const response = toTaskResponse({
        id: 10,
        title: 'Отчёт',
        description: '',
        deadline: null,
        status: 'Новое',
        assigneeId: 2,
        assignee: ivan,
        createdById: 1,
        createdBy: anna,
        assignedById: 1,
        assignedBy: anna,
        createdAt: new Date('2026-07-22T00:00:00Z'),
        updatedAt: new Date('2026-07-22T00:00:00Z'),
      });

      expect(response.assignee).toEqual({ id: 2, username: 'ivan' });
      expect(JSON.stringify(response)).not.toContain('mustChangePassword');
      expect(JSON.stringify(response)).not.toContain('passwordHash');
      expect(JSON.stringify(response)).not.toContain('"role"');
    });
  });
});
