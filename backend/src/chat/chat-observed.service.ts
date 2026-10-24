import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { ChatAccessService } from './chat-access.service';
import { ChatService } from './chat.service';
import { OBSERVERS_CTE } from './chat-observation.policy';
import { ChatMessage } from './entities/chat-message.entity';
import type { ObservedRoom, ObservedRoomsPage } from './dto/chat.views';
import type {
  HistoryQuery,
  MediaQuery,
  RoomTasksQuery,
} from './dto/chat.inputs';

interface RoomCursor {
  time: string | null;
  id: number;
}
const PAGE_SIZE = 25;

function decodeCursor(value?: string): RoomCursor | null {
  if (value === undefined) return null;
  try {
    if (value.length > 256 || !/^[\w-]+$/.test(value))
      throw new Error('Invalid cursor');
    const parsed: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    );
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('time' in parsed) ||
      !('id' in parsed) ||
      !Number.isSafeInteger(parsed.id) ||
      Number(parsed.id) < 1 ||
      (parsed.time !== null &&
        (typeof parsed.time !== 'string' ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(parsed.time) ||
          !Number.isFinite(Date.parse(parsed.time))))
    ) {
      throw new Error('Invalid cursor');
    }
    return parsed as RoomCursor;
  } catch {
    throw new BadRequestException('Некорректный курсор списка');
  }
}

@Injectable()
export class ChatObservedService {
  constructor(
    private readonly access: ChatAccessService,
    private readonly chat: ChatService,
    private readonly db: DataSource,
  ) {}

  async rooms(userId: number, value?: string): Promise<ObservedRoomsPage> {
    const actor = await this.access.seated(userId);
    if (!this.access.observation.enabled)
      throw new NotFoundException('Раздел недоступен');
    const cursor = decodeCursor(value);
    const rows = await this.db.query<
      (ObservedRoom & { stamp: string | null })[]
    >(
      `${OBSERVERS_CTE}
      SELECT r.id AS "roomId", true AS "canWrite",
        json_build_object('id', a.id, 'number', a.number, 'name', a.name) AS first,
        json_build_object('id', b.id, 'number', b.number, 'name', b.name) AS second,
        to_char(r."lastMessageAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS stamp
      FROM observers o JOIN chat_room r ON r.id = o."roomId"
        JOIN cabinet a ON a.id = r."cabinetLowId" JOIN cabinet b ON b.id = r."cabinetHighId"
      WHERE o."cabinetId" = $1 AND ($3::integer IS NULL OR
        ($2::timestamptz IS NOT NULL AND (r."lastMessageAt" < $2 OR r."lastMessageAt" IS NULL
          OR (r."lastMessageAt" = $2 AND r.id < $3))) OR
        ($2::timestamptz IS NULL AND r."lastMessageAt" IS NULL AND r.id < $3))
      ORDER BY r."lastMessageAt" DESC NULLS LAST, r.id DESC LIMIT $4`,
      [
        actor.cabinetId,
        cursor?.time ?? null,
        cursor?.id ?? null,
        PAGE_SIZE + 1,
      ],
    );
    const page = rows.slice(0, PAGE_SIZE);
    const last = page.at(-1);
    return {
      rooms: page.map(({ roomId, first, second }) => ({
        roomId,
        first,
        second,
        canWrite: true,
      })),
      nextCursor:
        rows.length > PAGE_SIZE && last
          ? Buffer.from(
              JSON.stringify({ time: last.stamp, id: last.roomId }),
            ).toString('base64url')
          : null,
    };
  }

  async room(userId: number, id: number): Promise<ObservedRoom> {
    const room = await this.access.observedRoom(userId, id);
    const cabinets = await this.db
      .getRepository(Cabinet)
      .findBy({ id: In([room.cabinetLowId, room.cabinetHighId]) });
    const ref = (id: number) => {
      const c = cabinets.find((c) => c.id === id);
      if (!c) throw new NotFoundException('Кабинет не найден');
      return { id: c.id, number: c.number, name: c.name };
    };
    return {
      roomId: id,
      first: ref(room.cabinetLowId),
      second: ref(room.cabinetHighId),
      canWrite: true,
    };
  }

  async history(userId: number, id: number, query: HistoryQuery) {
    return this.chat.historyForRoom(
      await this.access.observedRoom(userId, id),
      query,
    );
  }
  async search(userId: number, id: number, q: string) {
    return this.chat.searchForRoom(
      await this.access.observedRoom(userId, id),
      q,
    );
  }
  async media(userId: number, id: number, query: MediaQuery) {
    return this.chat.mediaForRoom(
      await this.access.observedRoom(userId, id),
      query,
    );
  }
  async tasks(userId: number, id: number, query: RoomTasksQuery) {
    return this.chat.tasksForRoom(
      await this.access.observedRoom(userId, id),
      query,
    );
  }
  async members(userId: number, id: number) {
    const room = await this.access.observedRoom(userId, id);
    const members = await this.chat.membersForPair(
      room.cabinetLowId,
      room.cabinetHighId,
    );
    return { first: members.me, second: members.peer };
  }
  async readers(userId: number, id: number, messageId: number) {
    const room = await this.access.observedRoom(userId, id);
    const message = await this.db
      .getRepository(ChatMessage)
      .findOneBy({ id: messageId, roomId: id });
    if (!message) throw new NotFoundException('Сообщение не найдено');
    return this.chat.readersForMessage(room, message);
  }
}
