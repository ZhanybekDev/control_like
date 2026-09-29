import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  TASK_REMOVED,
  TASK_STATUS_CHANGED,
  TASK_UPDATED,
} from '../common/domain-events';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { toTaskResponse } from './dto/task-response.dto';
import { TaskComment } from './task-comment.entity';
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
    delete: jest.fn(() => Promise.resolve({ affected: 1 })),
    // New tasks are written through the manager so the chat can create one
    // inside its own transaction.
    manager: {
      create: jest.fn((_entity: unknown, data: Partial<Task>) => data as Task),
      save: jest.fn((task: Task) => Promise.resolve({ ...task, id: 10 })),
    },
  };
  const events = { emit: jest.fn() };
  const comments = {
    find: jest.fn(() => Promise.resolve([])),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<TaskComment>) => data as TaskComment),
    save: jest.fn((c: TaskComment) => Promise.resolve({ ...c, id: 77 })),
    delete: jest.fn(() => Promise.resolve({ affected: 1 })),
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
        { provide: getRepositoryToken(TaskComment), useValue: comments },
        { provide: UsersService, useValue: users },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();
    service = module.get(TasksService);
    repo.findOne.mockResolvedValue({ id: 10 });
  });

  describe('list', () => {
    it('should_return_only_tasks_assigned_to_the_actor_for_inbox', async () => {
      const mine = { id: 1, assigneeId: ANNA.id } as Task;
      repo.find.mockImplementation(({ where }: { where: object }) =>
        Promise.resolve(
          JSON.stringify(where) === JSON.stringify({ assigneeId: ANNA.id })
            ? [mine]
            : [],
        ),
      );
      await expect(service.list(ANNA, 'inbox')).resolves.toEqual([mine]);
    });

    it('should_return_only_tasks_the_actor_gave_out_for_outbox', async () => {
      const handedOut = { id: 2, assignedById: ANNA.id } as Task;
      repo.find.mockImplementation(({ where }: { where: object }) =>
        Promise.resolve(
          JSON.stringify(where) === JSON.stringify({ assignedById: ANNA.id })
            ? [handedOut]
            : [],
        ),
      );
      await expect(service.list(ANNA, 'outbox')).resolves.toEqual([handedOut]);
      // A task given to me must not show up as one I handed out.
      await expect(service.list(IVAN, 'outbox')).resolves.toEqual([]);
    });

    it('should_resolve_participants_by_join_rather_than_per_task_lookups', async () => {
      repo.find.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }] as Task[]);
      await service.list(ANNA, 'inbox');
      // The N+1 the source had came from a findById per participant per task.
      expect(users.findById).not.toHaveBeenCalled();
      expect(repo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          relations: { assignee: true, createdBy: true, assignedBy: true },
          order: { createdAt: 'DESC' },
        }),
      );
    });
  });

  describe('create', () => {
    it('should_make_the_creator_the_giver_when_assigning_to_someone_else', async () => {
      await service.create(ANNA, { assigneeId: IVAN_ID, title: 'Отчёт' });
      expect(repo.manager.create).toHaveBeenCalledWith(
        Task,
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
      expect(repo.manager.create).toHaveBeenCalledWith(
        Task,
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
      expect(repo.manager.save).not.toHaveBeenCalled();
    });

    it('should_404_when_the_assignee_does_not_exist', async () => {
      await expect(
        service.create(ANNA, { assigneeId: 999, title: 'В никуда' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.manager.save).not.toHaveBeenCalled();
    });

    it('should_404_when_the_named_giver_does_not_exist', async () => {
      await expect(
        service.create(ANNA, {
          assigneeId: ANNA.id,
          assignedById: 999,
          title: 'От призрака',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.manager.save).not.toHaveBeenCalled();
    });

    it('should_default_description_to_empty_and_deadline_to_null', async () => {
      await service.create(ANNA, { assigneeId: IVAN_ID, title: 'Без деталей' });
      expect(repo.manager.create).toHaveBeenCalledWith(
        Task,
        expect.objectContaining({ description: '', deadline: null }),
      );
    });
  });

  // «я выдаю»: anna hands a task to ivan, so anna is creator and giver.
  // «мне выдали»: anna records a task ivan gave her, so anna is creator and
  // assignee while ivan is the giver.
  function givenByAnna(over: Partial<Task> = {}): Task {
    return {
      id: 10,
      title: 'Отчёт',
      description: '',
      deadline: null,
      status: 'Новое',
      assigneeId: IVAN_ID,
      createdById: ANNA.id,
      assignedById: ANNA.id,
      ...over,
    } as Task;
  }

  function receivedByAnna(over: Partial<Task> = {}): Task {
    return givenByAnna({
      assigneeId: ANNA.id,
      createdById: ANNA.id,
      assignedById: IVAN_ID,
      ...over,
    });
  }

  const IVAN: AuthenticatedUser = {
    id: IVAN_ID,
    username: 'ivan',
    role: 'user',
    mustChangePassword: false,
  };
  const OUTSIDER: AuthenticatedUser = {
    id: 99,
    username: 'oleg',
    role: 'user',
    mustChangePassword: false,
  };

  function load(task: Task): void {
    repo.findOne.mockResolvedValue(task);
  }

  describe('access', () => {
    it('should_403_a_non_participant_on_read', async () => {
      load(givenByAnna());
      await expect(service.findOne(OUTSIDER, 10)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('should_403_a_non_participant_on_update', async () => {
      load(givenByAnna());
      await expect(
        service.update(OUTSIDER, 10, { status: 'В работе' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should_403_a_non_participant_on_delete', async () => {
      load(givenByAnna());
      await expect(service.remove(OUTSIDER, 10)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('should_403_a_participant_who_is_not_an_owner_on_delete', async () => {
      // Distinguishes «ownership is required» from «the outsider merely wasn't
      // a participant»: ivan is a participant here and must still be refused.
      load(givenByAnna());
      await expect(service.remove(IVAN, 10)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('should_let_every_participant_read', async () => {
      load(givenByAnna());
      await expect(service.findOne(IVAN, 10)).resolves.toBeDefined();
      await expect(service.findOne(ANNA, 10)).resolves.toBeDefined();
    });
  });

  describe('status machine', () => {
    it('should_let_the_assignee_move_between_open_statuses', async () => {
      load(givenByAnna({ status: 'Новое' }));
      await service.update(IVAN, 10, { status: 'В работе' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'В работе' }),
      );
    });

    it('should_let_the_assignee_move_a_status_backwards', async () => {
      load(givenByAnna({ status: 'Выполнено' }));
      await service.update(IVAN, 10, { status: 'В работе' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'В работе' }),
      );
    });

    it('should_announce_a_status_change_to_the_chat', async () => {
      load(givenByAnna({ status: 'Новое' }));
      await service.update(IVAN, 10, { status: 'В работе' });
      expect(events.emit).toHaveBeenCalledWith(TASK_STATUS_CHANGED, {
        taskId: 10,
        actorId: IVAN_ID,
        previousStatus: 'Новое',
        status: 'В работе',
      });
      expect(events.emit).not.toHaveBeenCalledWith(
        TASK_UPDATED,
        expect.anything(),
      );
    });

    it('should_stay_silent_when_the_status_is_set_to_what_it_already_is', async () => {
      load(givenByAnna({ status: 'В работе' }));
      await service.update(IVAN, 10, { status: 'В работе' });
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('should_403_the_giver_moving_an_open_status', async () => {
      load(givenByAnna({ status: 'Новое' }));
      await expect(
        service.update(ANNA, 10, { status: 'В работе' }),
      ).rejects.toThrow('Статус меняет исполнитель');
    });

    it('should_let_the_giver_accept_a_completed_task', async () => {
      load(givenByAnna({ status: 'Выполнено' }));
      await service.update(ANNA, 10, { status: 'Принято' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'Принято' }),
      );
    });

    it('should_403_accepting_a_task_that_is_not_completed', async () => {
      load(givenByAnna({ status: 'В работе' }));
      await expect(
        service.update(ANNA, 10, { status: 'Принято' }),
      ).rejects.toThrow('Принять можно только выполненное задание');
    });

    it('should_403_the_assignee_accepting', async () => {
      load(givenByAnna({ status: 'Выполнено' }));
      await expect(
        service.update(IVAN, 10, { status: 'Принято' }),
      ).rejects.toThrow('Принять задание может только выдавший');
    });

    it('should_403_the_creator_accepting_a_task_given_to_them', async () => {
      // The «мне выдали» hole: anna entered it and executes it, so without the
      // giver check she could accept her own work.
      load(receivedByAnna({ status: 'Выполнено' }));
      await expect(
        service.update(ANNA, 10, { status: 'Принято' }),
      ).rejects.toThrow('Принять задание может только выдавший');
    });

    it('should_freeze_an_accepted_task_for_every_patch', async () => {
      load(givenByAnna({ status: 'Принято' }));
      await expect(
        service.update(ANNA, 10, { title: 'Другое имя' }),
      ).rejects.toThrow('Задание уже принято');
      await expect(
        service.update(IVAN, 10, { status: 'В работе' }),
      ).rejects.toThrow('Задание уже принято');
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('content edits', () => {
    it('should_let_an_owner_edit_content', async () => {
      load(givenByAnna());
      await service.update(ANNA, 10, { title: 'Новый заголовок' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Новый заголовок' }),
      );
    });

    it('should_announce_a_content_edit_so_chat_cards_redraw', async () => {
      load(givenByAnna());
      await service.update(ANNA, 10, { title: 'Новый заголовок' });
      expect(events.emit).toHaveBeenCalledWith(TASK_UPDATED, { taskId: 10 });
      expect(events.emit).not.toHaveBeenCalledWith(
        TASK_STATUS_CHANGED,
        expect.anything(),
      );
    });

    it('should_let_the_creator_of_a_received_task_edit_and_delete_it', async () => {
      load(receivedByAnna());
      await service.update(ANNA, 10, { title: 'Уточнил формулировку' });
      expect(repo.save).toHaveBeenCalled();

      load(receivedByAnna());
      await service.remove(ANNA, 10);
      expect(repo.delete).toHaveBeenCalledWith(10);
      expect(events.emit).toHaveBeenCalledWith(TASK_REMOVED, { taskId: 10 });
    });

    it('should_403_an_assignee_who_is_not_an_owner', async () => {
      load(givenByAnna());
      await expect(
        service.update(IVAN, 10, { description: 'Дописал' }),
      ).rejects.toThrow('Изменить задание может только выдавший');
    });

    it('should_reject_a_mixed_payload_whole_when_only_one_group_is_allowed', async () => {
      load(givenByAnna());
      await expect(
        service.update(IVAN, 10, { status: 'В работе', title: 'И имя' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_clear_the_deadline_when_it_is_explicitly_null', async () => {
      load(givenByAnna({ deadline: new Date('2026-08-01T00:00:00Z') }));
      await service.update(ANNA, 10, { deadline: null });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ deadline: null }),
      );
    });

    it('should_set_a_real_date_when_a_deadline_is_provided', async () => {
      load(givenByAnna());
      await service.update(ANNA, 10, { deadline: '2026-08-01T00:00:00.000Z' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          deadline: new Date('2026-08-01T00:00:00.000Z'),
        }),
      );
    });

    it('should_400_an_empty_payload', async () => {
      load(givenByAnna());
      await expect(service.update(ANNA, 10, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('remove', () => {
    it('should_let_an_owner_delete', async () => {
      load(givenByAnna());
      await service.remove(ANNA, 10);
      expect(repo.delete).toHaveBeenCalledWith(10);
    });

    it('should_403_an_assignee_who_is_not_an_owner', async () => {
      load(givenByAnna());
      await expect(service.remove(IVAN, 10)).rejects.toThrow(
        'Удалить задание может только выдавший',
      );
    });
  });

  describe('comments', () => {
    it('should_let_a_participant_read_the_thread', async () => {
      load(givenByAnna());
      await service.listComments(IVAN, 10);
      expect(comments.find).toHaveBeenCalledWith({
        where: { taskId: 10 },
        relations: { author: true },
        order: { createdAt: 'ASC' },
      });
    });

    it('should_403_a_non_participant_reading_or_posting', async () => {
      load(givenByAnna());
      await expect(service.listComments(OUTSIDER, 10)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        service.addComment(OUTSIDER, 10, { text: 'привет' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('should_stay_open_on_an_accepted_task', async () => {
      load(givenByAnna({ status: 'Принято' }));
      comments.findOne.mockResolvedValue({
        id: 77,
        author: userRow(1, 'anna'),
      });
      await expect(
        service.addComment(ANNA, 10, { text: 'спасибо' }),
      ).resolves.toBeDefined();
    });

    it('should_let_only_the_author_delete_their_comment', async () => {
      comments.findOne.mockResolvedValue({
        id: 77,
        taskId: 10,
        authorId: ANNA.id,
      });
      await expect(service.removeComment(IVAN, 10, 77)).rejects.toThrow(
        'Удалить можно только свой комментарий',
      );

      comments.findOne.mockResolvedValue({
        id: 77,
        taskId: 10,
        authorId: ANNA.id,
      });
      await service.removeComment(ANNA, 10, 77);
      expect(comments.delete).toHaveBeenCalledWith(77);
    });

    it('should_404_a_comment_that_belongs_to_another_task', async () => {
      comments.findOne.mockResolvedValue({
        id: 77,
        taskId: 999,
        authorId: ANNA.id,
      });
      await expect(service.removeComment(ANNA, 10, 77)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(comments.delete).not.toHaveBeenCalled();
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
