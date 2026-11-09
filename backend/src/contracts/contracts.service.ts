import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { APP_TIME_ZONE } from '../common/time.constants';
import {
  contractStatusOf,
  daysLeftOf,
  todayIsoInZone,
  type ContractStatus,
} from './contract-status';
import { CONTRACT_REQUIRED_FIELDS } from './contracts.constants';
import { CreateContractDto } from './dto/create-contract.dto';
import { TerminateContractDto } from './dto/terminate-contract.dto';
import { ExtendContractDto } from './dto/extend-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { ContractExtension } from './entities/contract-extension.entity';
import { EmploymentContract } from './entities/employment-contract.entity';

/**
 * Контракт с выведенным состоянием.
 *
 * Данные человека — собственные поля записи: контрактника в системе нет, и
 * подставлять их неоткуда. Для кадрового документа это и правильно — он
 * фиксирует, кем человек был на момент подписания.
 */
// Одно продление, как его показывает интерфейс.
export interface ContractExtensionView {
  id: number;
  previousEndDate: string;
  newEndDate: string;
  number: string | null;
  note: string | null;
  createdAt: Date;
}

export interface ContractView {
  id: number;
  fullName: string;
  position: string | null;
  district: string | null;
  number: string | null;
  startDate: string;
  endDate: string;
  terminatedOn: string | null;
  terminationReason: string | null;
  note: string | null;
  status: ContractStatus;
  // 0 — срок кончается сегодня, отрицательное — уже кончился.
  daysLeft: number;
  // История продлений, от старого к новому. Пустая, пока не продлевали.
  extensions: ContractExtensionView[];
  createdAt: Date;
}

@Injectable()
export class ContractsService {
  constructor(
    @InjectRepository(EmploymentContract)
    private readonly contracts: Repository<EmploymentContract>,
  ) {}

  /**
   * Весь реестр, свежие сроки сверху.
   *
   * Фильтрация и поиск — на клиенте: контрактов десятки, как и сотрудников, и
   * серверная пагинация здесь добавила бы состояние, которым нечего окупить.
   */
  async findAll(now = new Date()): Promise<ContractView[]> {
    const rows = await this.contracts.find({
      relations: { extensions: true },
      order: { endDate: 'DESC', id: 'DESC' },
    });
    const today = todayIsoInZone(now, APP_TIME_ZONE);
    return rows.map((row) => this.toView(row, today));
  }

  async create(
    dto: CreateContractDto,
    createdByUserId: number,
    now = new Date(),
  ): Promise<ContractView> {
    this.assertOrder(dto.startDate, dto.endDate);

    // Пересечение сроков с другими контрактами того же человека не
    // проверяется: надёжного ключа человека у контракта нет, а сверять по ФИО
    // нельзя — в кадровом списке там инициалы, и однофамильцы слились бы.
    const saved = await this.contracts.save(
      this.contracts.create({
        fullName: dto.fullName,
        position: dto.position,
        district: dto.district,
        startDate: dto.startDate,
        endDate: dto.endDate,
        number: dto.number ?? null,
        note: dto.note ?? null,
        terminatedOn: null,
        terminationReason: null,
        hrNotifiedDaysLeft: null,
        createdByUserId,
      }),
    );

    return this.viewOf(saved.id, now);
  }

  async update(
    id: number,
    dto: UpdateContractDto,
    now = new Date(),
  ): Promise<ContractView> {
    const saved = await this.contracts.manager.transaction(async (manager) => {
      const repository = manager.getRepository(EmploymentContract);
      const contract = await repository.findOne({ where: { id } });
      if (!contract) {
        throw new NotFoundException('Контракт не найден');
      }

      const startDate = dto.startDate ?? contract.startDate;
      const endDate = dto.endDate ?? contract.endDate;
      this.assertOrder(startDate, endDate);

      const datesChanged =
        startDate !== contract.startDate || endDate !== contract.endDate;

      contract.startDate = startDate;
      contract.endDate = endDate;
      if (dto.fullName !== undefined) contract.fullName = dto.fullName;
      if (dto.position !== undefined) contract.position = dto.position;
      if (dto.district !== undefined) contract.district = dto.district;
      if (dto.number !== undefined) contract.number = dto.number;
      if (dto.note !== undefined) contract.note = dto.note;

      // Перенос срока обнуляет память о предупреждении кадровику. Без этого
      // продление ломало бы рассылку молча: контракту, которому оставался день,
      // записан порог «5», и после переноса на три месяца ни один следующий
      // порог уже не был бы меньше — предупреждения по новому сроку не было бы.
      if (datesChanged) {
        contract.hrNotifiedDaysLeft = null;
      }

      return repository.save(contract);
    });

    return this.viewOf(saved.id, now);
  }

  /**
   * Продление контракта: переносим срок и записываем факт в историю.
   *
   * Второго контракта не заводим. Прежний порядок это делал — и оставлял
   * старую строку с датой окончания в прошлом и без расторжения, то есть
   * «просроченной» навсегда: она не уходила из счётчика и попадала в
   * ежедневную сводку кадровику каждый день. Договор с человеком один, у него
   * меняется срок.
   *
   * Данных человека продление не спрашивает — он тот же. Побочно это чинит и
   * прежнюю беду: форма требовала данные, которых нет у контрактов,
   * перенесённых из кадрового списка, и кнопка «Оформить» у них не оживала.
   */
  async extend(
    id: number,
    dto: ExtendContractDto,
    extendedByUserId: number,
    now = new Date(),
  ): Promise<ContractView> {
    await this.contracts.manager.transaction(async (manager) => {
      const repository = manager.getRepository(EmploymentContract);
      const contract = await repository.findOne({ where: { id } });
      if (!contract) {
        throw new NotFoundException('Контракт не найден');
      }
      if (contract.terminatedOn !== null) {
        throw new BadRequestException(
          'Расторгнутый контракт не продлевают — на новый срок оформляют новый договор',
        );
      }
      const missing = CONTRACT_REQUIRED_FIELDS.filter(
        (field) => (contract[field.key] ?? '').trim() === '',
      ).map((field) => field.label);
      if (missing.length > 0) {
        throw new BadRequestException(
          `Договор заполнен не полностью: не хватает ${missing.join(', ')}. Заполните карточку через «Изменить» и повторите продление`,
        );
      }
      if (dto.newEndDate <= contract.endDate) {
        throw new BadRequestException(
          `Новый срок должен быть позже текущего (${contract.endDate}). Сокращение срока — это правка контракта, а не продление`,
        );
      }

      await manager.getRepository(ContractExtension).insert({
        contractId: contract.id,
        previousEndDate: contract.endDate,
        newEndDate: dto.newEndDate,
        number: dto.number ?? null,
        note: dto.note ?? null,
        extendedByUserId,
      });

      contract.endDate = dto.newEndDate;
      // Та же причина, что и при правке дат: контракту, которому оставался
      // день, записан порог 5, и после переноса на три месяца ни один
      // следующий порог не окажется меньше — предупреждения по новому сроку не
      // было бы вовсе.
      contract.hrNotifiedDaysLeft = null;
      await repository.save(contract);
    });

    return this.viewOf(id, now);
  }

  /**
   * Досрочное расторжение. Строку не удаляем: контракт был, и реестр обязан это
   * помнить — удаление превратило бы расторжение в «его никогда не оформляли».
   */
  async terminate(
    id: number,
    dto: TerminateContractDto,
    now = new Date(),
  ): Promise<ContractView> {
    const contract = await this.contracts.findOne({ where: { id } });
    if (!contract) {
      throw new NotFoundException('Контракт не найден');
    }
    if (dto.terminatedOn < contract.startDate) {
      throw new BadRequestException('Дата расторжения раньше начала контракта');
    }

    contract.terminatedOn = dto.terminatedOn;
    contract.terminationReason = dto.terminationReason ?? null;
    await this.contracts.save(contract);

    return this.viewOf(id, now);
  }

  async remove(id: number): Promise<void> {
    const result = await this.contracts.delete({ id });
    if (result.affected === 0) {
      throw new NotFoundException('Контракт не найден');
    }
  }

  private async viewOf(id: number, now: Date): Promise<ContractView> {
    const row = await this.contracts.findOne({
      where: { id },
      relations: { extensions: true },
    });
    if (!row) {
      throw new NotFoundException('Контракт не найден');
    }
    return this.toView(row, todayIsoInZone(now, APP_TIME_ZONE));
  }

  private toView(row: EmploymentContract, todayIso: string): ContractView {
    return {
      id: row.id,
      fullName: row.fullName,
      position: row.position,
      district: row.district,
      number: row.number,
      startDate: row.startDate,
      endDate: row.endDate,
      terminatedOn: row.terminatedOn,
      terminationReason: row.terminationReason,
      note: row.note,
      status: contractStatusOf(row, todayIso),
      daysLeft: daysLeftOf(row, todayIso),
      // `row.extensions` без relations пришёл бы undefined, и `?? []` показал
      // бы пустую историю вместо ошибки. Связь грузится явно в findAll и
      // viewOf — единственных местах, откуда собирается ContractView.
      extensions: [...row.extensions]
        .sort((first, second) => first.id - second.id)
        .map((extension) => ({
          id: extension.id,
          previousEndDate: extension.previousEndDate,
          newEndDate: extension.newEndDate,
          number: extension.number,
          note: extension.note,
          createdAt: extension.createdAt,
        })),
      createdAt: row.createdAt,
    };
  }

  private assertOrder(startDate: string, endDate: string): void {
    if (endDate < startDate) {
      throw new BadRequestException(
        'Дата окончания раньше даты начала контракта',
      );
    }
  }
}
