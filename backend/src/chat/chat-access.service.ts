import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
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
  ) {}

  async seated(userId: number): Promise<SeatedPerson> {
    const person = await this.directory.person(userId);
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
  ): Promise<ChatRoom> {
    if (peerCabinetId === actor.cabinetId) {
      throw new BadRequestException(
        'Переписка идёт между разными кабинетами — внутри своего чата нет',
      );
    }
    const peer = await this.cabinets.findOne({ where: { id: peerCabinetId } });
    if (!peer) {
      throw new NotFoundException(`Кабинет #${peerCabinetId} не найден`);
    }
    const [low, high] = orderPair(actor.cabinetId, peerCabinetId);
    const pair = { cabinetLowId: low, cabinetHighId: high };
    // Сначала чтение: тред открывают на каждый запрос истории, поиска и
    // участников, а вставка-попытка тратила бы номер последовательности и
    // писала в WAL впустую. `orIgnore` ниже — только для гонки первого открытия.
    const existing = await this.rooms.findOne({ where: pair });
    if (existing) {
      return existing;
    }
    await this.rooms
      .createQueryBuilder()
      .insert()
      .into(ChatRoom)
      .values({ ...pair })
      .orIgnore()
      .execute();
    return this.rooms.findOneOrFail({ where: pair });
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
  ): Promise<{ room: ChatRoom; message: ChatMessage }> {
    const message = await this.messages.findOne({ where: { id: messageId } });
    if (!message) {
      throw new NotFoundException('Сообщение не найдено');
    }
    const room = await this.rooms.findOne({ where: { id: message.roomId } });
    if (!room || !isMember(room, actor.cabinetId)) {
      throw new NotFoundException('Сообщение не найдено');
    }
    return { room, message };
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
