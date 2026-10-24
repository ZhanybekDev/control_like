import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { ChatObservationPolicy } from './chat-observation.policy';
import {
  ChatDirectoryService,
  type ChatPerson,
} from './chat-directory.service';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';

/** Сотрудник, у которого есть кабинет, — только он пишет и читает треды. */
export type SeatedPerson = ChatPerson & { cabinetId: number };

export const NO_CABINET_MESSAGE =
  'Вам не назначен кабинет — чат откроется, когда кадровик укажет его в карточке';

/**
 * Кто и в какой тред может заглянуть.
 *
 * Проверяется на каждом запросе по свежей строке из базы, без кэша: пересадили
 * человека — следующий же запрос открывает ему другие треды, а старые
 * закрывает. Кэш здесь сэкономил бы миллисекунды ценой чужой переписки на
 * экране пересаженного.
 */
@Injectable()
export class ChatAccessService {
  constructor(
    private readonly directory: ChatDirectoryService,
    @InjectRepository(ChatRoom)
    private readonly rooms: Repository<ChatRoom>,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(Cabinet)
    private readonly cabinets: Repository<Cabinet>,
    readonly observation: ChatObservationPolicy,
  ) {}

  async seated(userId: number, manager?: EntityManager): Promise<SeatedPerson> {
    const person = await this.directory.person(userId, manager);
    if (!person) {
      throw new ForbiddenException('Логин отключён');
    }
    if (person.cabinetId === null) {
      throw new ForbiddenException(NO_CABINET_MESSAGE);
    }
    return { ...person, cabinetId: person.cabinetId };
  }

  /**
   * Тред «мой кабинет ↔ кабинет собеседника». Заводится при первом обращении:
   * пустой строки на каждую из сотен пар заранее никто не ждёт.
   */
  async roomWith(
    actor: SeatedPerson,
    peerCabinetId: number,
    manager?: EntityManager,
  ): Promise<ChatRoom> {
    const cabinets = manager ? manager.getRepository(Cabinet) : this.cabinets;
    const rooms = manager ? manager.getRepository(ChatRoom) : this.rooms;
    if (peerCabinetId === actor.cabinetId) {
      throw new BadRequestException(
        'Переписка идёт между разными кабинетами — внутри своего чата нет',
      );
    }
    const peer = await cabinets.findOne({ where: { id: peerCabinetId } });
    if (!peer) {
      throw new NotFoundException(`Кабинет #${peerCabinetId} не найден`);
    }
    const [low, high] = orderPair(actor.cabinetId, peerCabinetId);
    const pair = { cabinetLowId: low, cabinetHighId: high };
    // Сначала чтение: тред открывают на каждый запрос истории, поиска и
    // участников, а вставка-попытка тратила бы номер последовательности и
    // писала в WAL впустую. `orIgnore` ниже — только для гонки первого открытия.
    const existing = await rooms.findOne({ where: pair });
    if (existing) {
      return existing;
    }
    await rooms
      .createQueryBuilder()
      .insert()
      .into(ChatRoom)
      .values({ ...pair })
      .orIgnore()
      .execute();
    return rooms.findOneOrFail({ where: pair });
  }

  /**
   * Тред уже существующий — по его id (события сокета). Нужен только кабинет:
   * «печатает…» летит десятки раз в минуту, и перечитывать человека на каждое
   * нажатие клавиши незачем — кабинет сокета перекладывает `ChatGateway`.
   */
  async roomOfCabinet(cabinetId: number, roomId: number): Promise<ChatRoom> {
    const room = await this.rooms.findOne({ where: { id: roomId } });
    if (!room || !isMember(room, cabinetId)) {
      // Чужой тред неотличим от несуществующего: номер не подсказывает, что
      // за ним есть переписка.
      throw new NotFoundException('Тред не найден');
    }
    return room;
  }

  async message(
    actor: SeatedPerson,
    messageId: number,
    observedRoomId?: number,
    manager?: EntityManager,
  ): Promise<{ room: ChatRoom; message: ChatMessage }> {
    const messages = manager
      ? manager.getRepository(ChatMessage)
      : this.messages;
    const rooms = manager ? manager.getRepository(ChatRoom) : this.rooms;
    if (observedRoomId !== undefined) {
      const room = await this.observedRoom(
        actor.userId,
        observedRoomId,
        manager,
      );
      const message = await messages.findOne({
        where: { id: messageId, roomId: room.id },
        ...(manager ? { lock: { mode: 'pessimistic_write' as const } } : {}),
      });
      if (!message) throw new NotFoundException('Сообщение не найдено');
      return { room, message };
    }
    const message = await messages.findOne({
      where: { id: messageId },
      ...(manager ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!message) {
      throw new NotFoundException('Сообщение не найдено');
    }
    const room = await rooms.findOne({ where: { id: message.roomId } });
    if (
      room &&
      !isMember(room, actor.cabinetId) &&
      (await this.observation.canObserve(actor.cabinetId, room.id, manager))
    ) {
      throw new ForbiddenException(
        'Откройте переписку через дочерние кабинеты',
      );
    }
    if (!room || !isMember(room, actor.cabinetId)) {
      throw new NotFoundException('Сообщение не найдено');
    }
    return { room, message };
  }

  async observedRoom(
    userId: number,
    roomId: number,
    manager?: EntityManager,
  ): Promise<ChatRoom> {
    const actor = await this.seated(userId, manager);
    const room = await (
      manager ? manager.getRepository(ChatRoom) : this.rooms
    ).findOneBy({ id: roomId });
    if (
      !this.observation.enabled ||
      !room ||
      (!isMember(room, actor.cabinetId) &&
        !(await this.observation.canObserve(actor.cabinetId, roomId, manager)))
    ) {
      throw new NotFoundException('Тред не найден');
    }
    return room;
  }
}

export function orderPair(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

export function isMember(room: ChatRoom, cabinetId: number): boolean {
  return room.cabinetLowId === cabinetId || room.cabinetHighId === cabinetId;
}

/** Кабинет по ту сторону треда — для того, кто сидит в `cabinetId`. */
export function peerOf(room: ChatRoom, cabinetId: number): number {
  return room.cabinetLowId === cabinetId
    ? room.cabinetHighId
    : room.cabinetLowId;
}
