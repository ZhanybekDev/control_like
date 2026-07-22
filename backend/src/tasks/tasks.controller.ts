import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQuery } from './dto/list-tasks.query';
import { TaskResponse, toTaskResponse } from './dto/task-response.dto';
import { TasksService } from './tasks.service';

// No @Roles anywhere: the global JwtAuthGuard already requires a session, and
// every authenticated user takes part in the board on equal terms. Access to an
// individual task is decided by participation, not by role.
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListTasksQuery,
  ): Promise<TaskResponse[]> {
    const tasks = await this.tasks.list(actor, query.box);
    return tasks.map(toTaskResponse);
  }

  @Post()
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskResponse> {
    const task = await this.tasks.create(actor, dto);
    return toTaskResponse(task);
  }
}
