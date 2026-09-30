import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { MiniAppScope } from '../auth/decorators/miniapp-scope.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CommentResponse, toCommentResponse } from './dto/comment-response.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQuery } from './dto/list-tasks.query';
import { TaskResponse, toTaskResponse } from './dto/task-response.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TasksService } from './tasks.service';

// No @Roles anywhere: the global JwtAuthGuard already requires a session, and
// every authenticated user takes part in the board on equal terms. Access to an
// individual task is decided by participation, not by role.
//
// Route order matters — `@Get(':id')` must stay the last declaration in this
// file, or it swallows every literal path added after it.
//
// Mini App (вход из Telegram) смотрит задания, меняет статус и ведёт
// комментарии — эти маршруты помечены @MiniAppScope(). Ставить и удалять
// задачи — только на сайте.
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @MiniAppScope()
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

  @MiniAppScope()
  @Patch(':id')
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskResponse> {
    const task = await this.tasks.update(actor, id, dto);
    return toTaskResponse(task);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    await this.tasks.remove(actor, id);
  }

  @MiniAppScope()
  @Get(':id/comments')
  async listComments(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CommentResponse[]> {
    const comments = await this.tasks.listComments(actor, id);
    return comments.map(toCommentResponse);
  }

  @MiniAppScope()
  @Post(':id/comments')
  async addComment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentResponse> {
    const comment = await this.tasks.addComment(actor, id, dto);
    return toCommentResponse(comment);
  }

  @MiniAppScope()
  @Delete(':id/comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeComment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('commentId', ParseIntPipe) commentId: number,
  ): Promise<void> {
    await this.tasks.removeComment(actor, id, commentId);
  }

  // Keep last.
  @MiniAppScope()
  @Get(':id')
  async findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TaskResponse> {
    const task = await this.tasks.findOne(actor, id);
    return toTaskResponse(task);
  }
}
