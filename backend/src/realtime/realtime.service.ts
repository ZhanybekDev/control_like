import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { PresenceRegistry } from './presence.registry';

export const userRoom = (userId: number): string => `user:${userId}`;
export const cabinetRoom = (cabinetId: number): string => `cab:${cabinetId}`;

/**
 * Отправка событий живым вкладкам — для любого модуля, которому есть что
 * сказать сотруднику прямо сейчас (новое сообщение, уведомление).
 *
 * Сервер socket.io привязывает шлюз чата при старте. До привязки событий
 * слать некому, и вызов — ошибка порядка запуска, а не повод молчать.
 */
@Injectable()
export class RealtimeService {
  readonly presence = new PresenceRegistry();
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  toUser(userId: number, event: string, payload: unknown): void {
    this.io().to(userRoom(userId)).emit(event, payload);
  }

  toCabinets(cabinetIds: number[], event: string, payload: unknown): void {
    this.io().to(cabinetIds.map(cabinetRoom)).emit(event, payload);
  }

  toAll(event: string, payload: unknown): void {
    this.io().emit(event, payload);
  }

  /** Сокеты человека, чтобы пересадить их в другой кабинет или закрыть. */
  socketsOf(userId: number) {
    return this.io().in(userRoom(userId)).fetchSockets();
  }

  private io(): Server {
    if (!this.server) {
      throw new Error('RealtimeService: сервер socket.io ещё не привязан');
    }
    return this.server;
  }
}
