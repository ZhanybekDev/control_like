import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { APP_TIME_ZONE } from '../common/time.constants';
import {
  contractStatusOf,
  daysLeftOf,
  effectiveEndOf,
  rangesOverlap,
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
  pin: string | null;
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

    const saved = await this.contracts.manager.transaction(async (manager) => {
      const repository = manager.getRepository(EmploymentContract);
      // Замок на ПИН, а не на строку сотрудника: сотрудника в системе больше
      // нет, а без общего замка два одновременных сохранения оба прочитали бы
      // «пересечений нет» и оба вставили — в READ COMMITTED соседняя
      // транзакция своих незакоммиченных строк не показывает. Advisory-замок
      // живёт до конца транзакции и снимается сам.
      await this.lockPin(manager, dto.pin);
      const existing = await this.contractsWithPin(repository, dto.pin);
      this.assertNoOverlap(existing, {
        start: dto.startDate,
        end: dto.endDate,
      });

      return repository.save(
        repository.create({
          fullName: dto.fullName,
          pin: dto.pin,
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
    });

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

      const pin = dto.pin ?? contract.pin;
      await this.lockPin(manager, pin);
      const siblings = (await this.contractsWithPin(repository, pin)).filter(
        (row) => row.id !== id,
      );
      this.assertNoOverlap(siblings, { start: startDate, end: endDate });

      const datesChanged =
        startDate !== contract.startDate || endDate !== contract.endDate;

      contract.startDate = startDate;
      contract.endDate = endDate;
      contract.pin = pin;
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
   * прежнюю беду: форма требовала ПИН и район, которых нет у контрактов,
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

      await this.lockPin(manager, contract.pin);
      const siblings = (
        await this.contractsWithPin(repository, contract.pin)
      ).filter((row) => row.id !== id);
      this.assertNoOverlap(siblings, {
        start: contract.startDate,
        end: dto.newEndDate,
      });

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

  /**
   * Общий замок по ПИНу на время транзакции.
   *
   * `hashtext` сводит строку к 32-битному числу, которого достаточно: замок
   * нужен только чтобы развести двух писателей по одному человеку, а случайное
   * совпадение хэшей у разных ПИНов приведёт лишь к тому, что один подождёт
   * другого — это не ошибка, а редкая лишняя сериализация.
   *
   * Пустой ПИН не запирается: у перенесённых строк его нет, и общий замок на
   * «пустоту» выстроил бы их всех в очередь друг за другом.
   */
  private async lockPin(
    manager: EntityManager,
    pin: string | null,
  ): Promise<void> {
    if (!pin) return;
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [pin]);
  }

  /**
   * Контракты того же человека — по ПИНу.
   *
   * Пустой ПИН не сверяется ни с чем: у перенесённых из кадрового списка строк
   * его нет, а сверять по ФИО нельзя — там инициалы, и «Акматова Ж.» с
   * «Акматовой Инабат Аббасовной» слились бы в одного человека.
   */
  private async contractsWithPin(
    repository: Repository<EmploymentContract>,
    pin: string | null,
  ): Promise<EmploymentContract[]> {
    if (!pin) return [];
    return repository.find({ where: { pin } });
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
      pin: row.pin,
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

  /**
   * У одного сотрудника не может быть двух контрактов на один и тот же день:
   * иначе непонятно, по какому из них он работает и какой срок истекает.
   *
   * Сравнение идёт по фактическому концу — расторгнутый досрочно контракт
   * освобождает остаток периода, и следующий может начаться со следующего дня.
   */
  private assertNoOverlap(
    existing: EmploymentContract[],
    candidate: { start: string; end: string },
  ): void {
    const clash = existing.find((row) =>
      rangesOverlap(
        { start: row.startDate, end: effectiveEndOf(row) },
        candidate,
      ),
    );
    if (clash) {
      throw new ConflictException(
        `У сотрудника уже есть контракт на этот период: ${clash.startDate} — ${effectiveEndOf(clash)}`,
      );
    }
  }
}
