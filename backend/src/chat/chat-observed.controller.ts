import {
  Controller,
  Body,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  HttpCode,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { MiniAppScope } from '../auth/decorators/miniapp-scope.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  HistoryQuery,
  MediaQuery,
  RoomTasksQuery,
  SearchQuery,
  SendMessageDto,
  EditMessageDto,
  ForwardMessagesDto,
} from './dto/chat.inputs';
import { ChatObservedService } from './chat-observed.service';
import { ChatService } from './chat.service';

@MiniAppScope()
@SkipThrottle()
@Controller('chat/observed-rooms')
export class ChatObservedController {
  constructor(
    private readonly observed: ChatObservedService,
    private readonly chat: ChatService,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @Post(':id/messages')
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendMessageDto,
  ) {
    return this.chat.sendObserved(user.id, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Patch(':id/messages/:messageId')
  edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('messageId', ParseIntPipe) messageId: number,
    @Body() dto: EditMessageDto,
  ) {
    return this.chat.edit(user.id, messageId, dto, id);
  }

  @Delete(':id/messages/:messageId')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('messageId', ParseIntPipe) messageId: number,
  ) {
    return this.chat.remove(user.id, messageId, id);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post(':id/forward')
  forward(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ForwardMessagesDto,
  ) {
    return this.chat.forward(user.id, dto, id);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get()
  rooms(
    @CurrentUser() user: AuthenticatedUser,
    @Query('cursor') cursor?: string,
  ) {
    return this.observed.rooms(user.id, cursor);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id')
  room(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.observed.room(user.id, id);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/messages')
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: HistoryQuery,
  ) {
    return this.observed.history(user.id, id, query);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/search')
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: SearchQuery,
  ) {
    return this.observed.search(user.id, id, query.q);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/media')
  media(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: MediaQuery,
  ) {
    return this.observed.media(user.id, id, query);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/tasks')
  tasks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: RoomTasksQuery,
  ) {
    return this.observed.tasks(user.id, id, query);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/members')
  members(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.observed.members(user.id, id);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/messages/:messageId/readers')
  readers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('messageId', ParseIntPipe) messageId: number,
  ) {
    return this.observed.readers(user.id, id, messageId);
  }
}
