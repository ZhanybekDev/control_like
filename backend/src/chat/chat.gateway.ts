import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import {
  CABINETS_CHANGED,
  CHAT_MEMBER_CHANGED,
  type ChatMemberChangedEvent,
} from '../common/domain-events';
import { ClientEvent, ServerEvent } from '../realtime/realtime.events';
import {
  cabinetRoom,
  RealtimeService,
  userRoom,
} from '../realtime/realtime.service';
import {
  SocketAuthError,
  SocketAuthService,
} from '../realtime/socket-auth.service';
import { ChatAccessService } from './chat-access.service';
import { ChatDirectoryService, displayNameOf } from './chat-directory.service';

interface SocketData {
  userId: number;
  cabinetId: number | null;
  name: string;
  expiryTimer: NodeJS.Timeout;
}

type ChatSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

// setTimeout не принимает задержку больше ~24,8 суток; токен живёт меньше, но
// граница нужна, чтобы настройка JWT_EXPIRES_IN не превратилась в мгновенный
// разрыв из-за переполнения.
const MAX_TIMER_MS = 2_147_483_647;

function roomIdOf(payload: unknown): number | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const value = (payload as { roomId?: unknown }).roomId;
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/**
 * Живое соединение вкладки: новые сообщения, «печатает…», кто в сети, куда
 * смотрит человек (от этого зависит, будить ли его уведомлением).
 *
 * Соединение открывает любой действующий логин — колокольчик нужен и тем, у
 * кого нет кабинета. В комнату кабинета сокет попадает, только если кабинет
 * есть; пересадка перекладывает все сокеты человека сразу.
 */
@WebSocketGateway()
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly realtime: RealtimeService,
    private readonly auth: SocketAuthService,
    private readonly directory: ChatDirectoryService,
    private readonly access: ChatAccessService,
  ) {}

  afterInit(server: Server): void {
    this.realtime.bind(server);
    server.use((socket, next) => {
      void this.authenticate(socket as ChatSocket)
        .then(() => next())
        .catch((error: unknown) => {
          if (!(error instanceof SocketAuthError)) {
            this.logger.error(
              'Сбой проверки соединения',
              error instanceof Error ? error.stack : String(error),
            );
          }
          next(new Error('unauthorized'));
        });
    });
  }

  handleConnection(socket: ChatSocket): void {
    const { userId, cabinetId } = socket.data;
    void socket.join(userRoom(userId));
    if (cabinetId !== null) void socket.join(cabinetRoom(cabinetId));
    const cameOnline = this.realtime.presence.add(socket.id, {
      userId,
      cabinetId,
      visible: false,
      focusedRoomId: null,
    });
    if (cameOnline) {
      this.realtime.toAll(ServerEvent.Presence, { userId, online: true });
    }
  }

  handleDisconnect(socket: ChatSocket): void {
    clearTimeout(socket.data.expiryTimer);
    const left = this.realtime.presence.remove(socket.id);
    if (left?.wentOffline) {
      this.realtime.toAll(ServerEvent.Presence, {
        userId: left.userId,
        online: false,
      });
    }
  }

  /** «Печатает…» — только в треды своего кабинета и мимо самого печатающего. */
  @SubscribeMessage(ClientEvent.Typing)
  async typing(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<void> {
    const roomId = roomIdOf(payload);
    const { cabinetId } = socket.data;
    if (roomId === null || cabinetId === null) return;
    const room = await this.access
      .roomOfCabinet(cabinetId, roomId)
      .catch(() => null);
    if (!room) return;
    socket
      .to([cabinetRoom(room.cabinetLowId), cabinetRoom(room.cabinetHighId)])
      .emit(ServerEvent.Typing, {
        roomId: room.id,
        userId: socket.data.userId,
        name: socket.data.name,
      });
  }

  /** Какой тред открыт во вкладке — человеку в нём уведомления не нужны. */
  @SubscribeMessage(ClientEvent.Focus)
  async focus(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<void> {
    const roomId = roomIdOf(payload);
    const { cabinetId } = socket.data;
    if (roomId === null || cabinetId === null) {
      this.realtime.presence.update(socket.id, { focusedRoomId: null });
      return;
    }
    const room = await this.access
      .roomOfCabinet(cabinetId, roomId)
      .catch(() => null);
    this.realtime.presence.update(socket.id, {
      focusedRoomId: room ? room.id : null,
    });
  }

  @SubscribeMessage(ClientEvent.Visibility)
  visibility(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: unknown,
  ): void {
    const visible =
      typeof payload === 'object' &&
      payload !== null &&
      (payload as { visible?: unknown }).visible === true;
    this.realtime.presence.update(socket.id, { visible });
  }

  @OnEvent(CABINETS_CHANGED)
  cabinetsChanged(): void {
    this.realtime.toAll(ServerEvent.CabinetsChanged, {});
  }

  /**
   * Пересадили, удалили карточку, перенесли логин — сокеты человека
   * перекладываются в комнату нового кабинета или закрываются, если логина
   * больше нет. Вкладке сообщается, чтобы она перечитала свои треды.
   */
  @OnEvent(CHAT_MEMBER_CHANGED, { async: true })
  async memberChanged(event: ChatMemberChangedEvent): Promise<void> {
    for (const username of event.loginUsernames) {
      const person = await this.directory.personByUsername(username);
      if (!person) {
        await this.disconnectLogin(username);
        continue;
      }
      const sockets = await this.realtime.socketsOf(person.userId);
      for (const socket of sockets) {
        const previous = (socket.data as SocketData).cabinetId;
        if (previous === person.cabinetId) continue;
        if (previous !== null) socket.leave(cabinetRoom(previous));
        if (person.cabinetId !== null)
          socket.join(cabinetRoom(person.cabinetId));
        (socket.data as SocketData).cabinetId = person.cabinetId;
        this.realtime.presence.update(socket.id, {
          cabinetId: person.cabinetId,
          focusedRoomId: null,
        });
      }
      this.realtime.toUser(person.userId, ServerEvent.AccessChanged, {
        cabinetId: person.cabinetId,
      });
    }
  }

  private async authenticate(socket: ChatSocket): Promise<void> {
    const identity = await this.auth.authenticate(socket.handshake);
    const person = await this.directory.person(identity.userId);
    if (!person) throw new SocketAuthError('логин без доступа');
    socket.data.userId = person.userId;
    socket.data.cabinetId = person.cabinetId;
    socket.data.name = displayNameOf(person);
    // Токен истёк — соединение закрывается: иначе вкладка продолжала бы
    // получать переписку после того, как сессия кончилась.
    socket.data.expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.min(
        Math.max(identity.expiresAt.getTime() - Date.now(), 0),
        MAX_TIMER_MS,
      ),
    );
  }

  /** Отключённый логин не находится по имени — его сокеты ищутся в реестре. */
  private async disconnectLogin(username: string): Promise<void> {
    const user = await this.directory.userIdByUsername(username);
    if (user === null) return;
    const sockets = await this.realtime.socketsOf(user);
    for (const socket of sockets) socket.disconnect(true);
  }
}
