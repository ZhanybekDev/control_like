/**
 * Кто сейчас на связи и куда смотрит — по каждому открытому соединению.
 *
 * Держится в памяти процесса: это состояние живых сокетов, оно умирает вместе
 * с ними, и хранить его дольше незачем. От него зависит, куда уходит
 * уведомление: человеку, который смотрит в тред, — никуда; видит вкладку —
 * тост; вкладка спрятана — Web Push; не на связи вовсе — ещё и Telegram.
 */
export interface SocketPresence {
  userId: number;
  cabinetId: number | null;
  /** Вкладка на экране (`document.visibilityState === 'visible'`). */
  visible: boolean;
  /** Тред, открытый в этой вкладке. */
  focusedRoomId: number | null;
}

export class PresenceRegistry {
  private readonly sockets = new Map<string, SocketPresence>();
  private readonly byUser = new Map<number, Set<string>>();

  /** true — это первое соединение человека: он только что появился в сети. */
  add(socketId: string, presence: SocketPresence): boolean {
    this.sockets.set(socketId, presence);
    const ids = this.byUser.get(presence.userId) ?? new Set<string>();
    const cameOnline = ids.size === 0;
    ids.add(socketId);
    this.byUser.set(presence.userId, ids);
    return cameOnline;
  }

  /** Возвращает человека, если это было его последнее соединение. */
  remove(socketId: string): { userId: number; wentOffline: boolean } | null {
    const presence = this.sockets.get(socketId);
    if (!presence) return null;
    this.sockets.delete(socketId);
    const ids = this.byUser.get(presence.userId);
    ids?.delete(socketId);
    const wentOffline = !ids || ids.size === 0;
    if (wentOffline) this.byUser.delete(presence.userId);
    return { userId: presence.userId, wentOffline };
  }

  update(socketId: string, change: Partial<SocketPresence>): void {
    const presence = this.sockets.get(socketId);
    if (presence) Object.assign(presence, change);
  }

  get(socketId: string): SocketPresence | null {
    return this.sockets.get(socketId) ?? null;
  }

  socketIdsOf(userId: number): string[] {
    return [...(this.byUser.get(userId) ?? [])];
  }

  isOnline(userId: number): boolean {
    return (this.byUser.get(userId)?.size ?? 0) > 0;
  }

  /** Хоть одна вкладка человека сейчас на экране. */
  hasVisible(userId: number): boolean {
    return this.socketIdsOf(userId).some(
      (id) => this.sockets.get(id)?.visible === true,
    );
  }

  /** Человек видит этот тред прямо сейчас: открыт и вкладка на экране. */
  isViewingRoom(userId: number, roomId: number): boolean {
    return this.socketIdsOf(userId).some((id) => {
      const presence = this.sockets.get(id);
      return presence?.visible === true && presence.focusedRoomId === roomId;
    });
  }

  onlineUserIds(): number[] {
    return [...this.byUser.keys()];
  }
}
