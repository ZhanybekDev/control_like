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
import { SkipThrottle } from '@nestjs/throttler';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import {
  EditMessageDto,
  ForwardMessageDto,
  HistoryQuery,
  MarkReadDto,
  MediaQuery,
  SearchQuery,
  SendMessageDto,
} from './dto/chat.inputs';
import type {
  ChatMe,
  HistoryPage,
  MediaPage,
  MessageView,
  ReaderView,
  RoomDetail,
  RoomMembers,
  RoomSummary,
} from './dto/chat.views';

// Права роли на чат нет: доступ решает кабинет в карточке сотрудника, и
// проверяется он на каждом запросе (`ChatAccessService.seated`). Право на
// маршрутах было бы второй, независимой от кабинета галочкой, которую легко
// забыть выдать и нельзя объяснить.
//
// Лимит частоты снят: тред из полусотни сообщений — это десятки запросов
// превью и истории разом, а весь офис выходит в интернет с одного адреса.
// Маршруты закрыты сессией, анонимно их не нагрузить.
@SkipThrottle()
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): Promise<ChatMe> {
    return this.chat.me(user.id);
  }

  @Get('rooms')
  rooms(@CurrentUser() user: AuthenticatedUser): Promise<RoomSummary[]> {
    return this.chat.rooms(user.id);
  }

  @Get('rooms/:peer')
  room(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
  ): Promise<RoomDetail> {
    return this.chat.room(user.id, peer);
  }

  @Get('rooms/:peer/messages')
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
    @Query() query: HistoryQuery,
  ): Promise<HistoryPage> {
    return this.chat.history(user.id, peer, query);
  }

  @Post('rooms/:peer/messages')
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
    @Body() dto: SendMessageDto,
  ): Promise<MessageView> {
    return this.chat.send(user.id, peer, dto);
  }

  @Post('rooms/:peer/read')
  @HttpCode(HttpStatus.OK)
  read(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
    @Body() dto: MarkReadDto,
  ): Promise<{ lastReadSeq: number }> {
    return this.chat.markRead(user.id, peer, dto.seq);
  }

  @Get('rooms/:peer/search')
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
    @Query() query: SearchQuery,
  ): Promise<MessageView[]> {
    return this.chat.search(user.id, peer, query.q);
  }

  @Get('rooms/:peer/media')
  media(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
    @Query() query: MediaQuery,
  ): Promise<MediaPage> {
    return this.chat.media(user.id, peer, query);
  }

  @Get('rooms/:peer/members')
  members(
    @CurrentUser() user: AuthenticatedUser,
    @Param('peer', ParseIntPipe) peer: number,
  ): Promise<RoomMembers> {
    return this.chat.members(user.id, peer);
  }

  @Patch('messages/:id')
  edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditMessageDto,
  ): Promise<MessageView> {
    return this.chat.edit(user.id, id, dto);
  }

  @Delete('messages/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.chat.remove(user.id, id);
  }

  @Post('messages/:id/forward')
  @HttpCode(HttpStatus.OK)
  forward(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ForwardMessageDto,
  ): Promise<{ forwarded: number }> {
    return this.chat.forward(user.id, id, dto);
  }

  @Get('messages/:id/readers')
  readers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ReaderView[]> {
    return this.chat.readers(user.id, id);
  }
}
