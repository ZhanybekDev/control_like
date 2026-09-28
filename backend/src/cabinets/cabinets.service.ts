import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { isUniqueViolation } from '../common/db.constants';
import { CABINETS_CHANGED } from '../common/domain-events';
import { Cabinet } from './cabinet.entity';
import { chatLink } from './chat-link';
import type {
  CabinetResponse,
  CreateCabinetDto,
  UpdateCabinetDto,
} from './dto/cabinet.dto';

/** «3», «10», «3а» — по-человечески, а не как строки («10» < «3»). */
export function compareCabinetNumbers(a: string, b: string): number {
  return a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' });
}

@Injectable()
export class CabinetsService {
  constructor(
    @InjectRepository(Cabinet)
    private readonly cabinets: Repository<Cabinet>,
    private readonly events: EventEmitter2,
  ) {}

  async list(): Promise<CabinetResponse[]> {
    const rows = await this.cabinets
      .createQueryBuilder('cabinet')
      .leftJoin('account', 'account', 'account."cabinetId" = cabinet.id')
      .select('cabinet.id', 'id')
      .addSelect('cabinet.number', 'number')
      .addSelect('cabinet.name', 'name')
      .addSelect('COUNT(account.id)::int', 'memberCount')
      .groupBy('cabinet.id')
      .getRawMany<CabinetResponse>();
    return rows.sort((a, b) => compareCabinetNumbers(a.number, b.number));
  }

  async findOne(id: number): Promise<Cabinet> {
    const cabinet = await this.cabinets.findOne({ where: { id } });
    if (!cabinet) {
      throw new NotFoundException(`Кабинет #${id} не найден`);
    }
    return cabinet;
  }

  async create(dto: CreateCabinetDto): Promise<CabinetResponse> {
    const saved = await this.saveUnique(
      this.cabinets.create({ number: dto.number, name: dto.name }),
    );
    this.events.emit(CABINETS_CHANGED);
    return {
      id: saved.id,
      number: saved.number,
      name: saved.name,
      memberCount: 0,
    };
  }

  async update(id: number, dto: UpdateCabinetDto): Promise<CabinetResponse> {
    const cabinet = await this.findOne(id);
    const previousNumber = cabinet.number;
    if (dto.number !== undefined) cabinet.number = dto.number;
    if (dto.name !== undefined) cabinet.name = dto.name;
    const saved = await this.cabinets.manager.transaction(async (manager) => {
      const saved = await this.saveUnique(cabinet, manager);
      if (saved.number !== previousNumber) {
        // Колокольчик ведёт в тред по номеру кабинета. Без переписи старые
        // уведомления вели бы в никуда, а после обмена номерами — в чужой тред.
        await manager.query(
          `UPDATE "notification" SET link = $2 WHERE link = $1`,
          [chatLink(previousNumber), chatLink(saved.number)],
        );
      }
      return saved;
    });
    this.events.emit(CABINETS_CHANGED);
    const [{ memberCount }] = await this.cabinets.query<
      { memberCount: number }[]
    >(
      `SELECT COUNT(*)::int AS "memberCount" FROM "account" WHERE "cabinetId" = $1`,
      [id],
    );
    return {
      id: saved.id,
      number: saved.number,
      name: saved.name,
      memberCount,
    };
  }

  /**
   * Удаляется только пустой кабинет без переписки.
   *
   * Кабинет с людьми — это люди, у которых молча пропал бы чат. Кабинет с
   * перепиской — это история, которую никто не просил стирать. В обоих случаях
   * кадровику называется причина, а не отдаётся голая ошибка ключа.
   * Открытые, но пустые треды удаляются вместе с кабинетом.
   */
  async remove(id: number): Promise<void> {
    await this.findOne(id);
    await this.cabinets.manager.transaction(async (manager) => {
      // Замки до подсчётов: иначе сотрудник, пересаженный сюда, или сообщение,
      // дописанное в тред между проверкой и DELETE, молча пропали бы в каскаде
      // (SET NULL / CASCADE). С замками такие записи либо дождутся нас и
      // попадут в подсчёт, либо упадут на внешнем ключе с явной ошибкой.
      await manager.query(`SELECT id FROM "cabinet" WHERE id = $1 FOR UPDATE`, [
        id,
      ]);
      await manager.query(
        `SELECT id FROM "chat_room"
          WHERE "cabinetLowId" = $1 OR "cabinetHighId" = $1
            FOR UPDATE`,
        [id],
      );
      const [{ seated }] = await manager.query<{ seated: number }[]>(
        `SELECT COUNT(*)::int AS seated FROM "account" WHERE "cabinetId" = $1`,
        [id],
      );
      if (seated > 0) {
        throw new ConflictException(
          `В кабинете сидят сотрудники (${seated}) — сначала пересадите их`,
        );
      }
      const [{ messages }] = await manager.query<{ messages: number }[]>(
        `SELECT COUNT(m.id)::int AS messages
           FROM "chat_room" r
           JOIN "chat_message" m ON m."roomId" = r.id
          WHERE r."cabinetLowId" = $1 OR r."cabinetHighId" = $1`,
        [id],
      );
      if (messages > 0) {
        throw new ConflictException(
          'У кабинета есть переписка — переименуйте его вместо удаления',
        );
      }
      await manager.query(
        `DELETE FROM "chat_room" WHERE "cabinetLowId" = $1 OR "cabinetHighId" = $1`,
        [id],
      );
      await manager.delete(Cabinet, { id });
    });
    this.events.emit(CABINETS_CHANGED);
  }

  private async saveUnique(
    cabinet: Cabinet,
    manager: EntityManager = this.cabinets.manager,
  ): Promise<Cabinet> {
    try {
      return await manager.save(cabinet);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `Кабинет с номером «${cabinet.number}» уже есть`,
        );
      }
      throw error;
    }
  }
}
