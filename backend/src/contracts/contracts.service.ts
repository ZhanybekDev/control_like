import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { AccountsService } from '../accounts/accounts.service';
import { APP_TIME_ZONE } from '../common/time.constants';
import {
  contractStatusOf,
  daysLeftOf,
  effectiveEndOf,
  rangesOverlap,
  todayIsoInZone,
  type ContractStatus,
} from './contract-status';
import { CreateContractDto } from './dto/create-contract.dto';
import { TerminateContractDto } from './dto/terminate-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { EmploymentContract } from './entities/employment-contract.entity';

/**
 * Контракт вместе с данными сотрудника и выведенным состоянием.
 *
 * ФИО, ПИН, должность и ПССИ подставляются из `account` на каждом чтении, а не
 * копируются в таблицу контрактов: иначе переименование сотрудника оставило бы
 * в реестре его прежнее имя навсегда.
 */
export interface ContractView {
  id: number;
  accountId: number;
  fullName: string | null;
  pin: string | null;
  position: string | null;
  pssiName: string;
  // Аккаунт деактивирован. Такой контракт кадровик по-прежнему видит (иначе
  // открытый срок просто исчез бы с глаз), но в рассылку он не попадает.
  isAccountActive: boolean;
  number: string | null;
  startDate: string;
  endDate: string;
  terminatedOn: string | null;
  terminationReason: string | null;
  note: string | null;
  status: ContractStatus;
  // 0 — срок кончается сегодня, отрицательное — уже кончился.
  daysLeft: number;
  createdAt: Date;
}

@Injectable()
export class ContractsService {
  constructor(
    @InjectRepository(EmploymentContract)
    private readonly contracts: Repository<EmploymentContract>,
    private readonly accounts: AccountsService,
  ) {}

  /**
   * Весь реестр, свежие сроки сверху.
   *
   * Фильтрация и поиск — на клиенте: контрактов десятки, как и сотрудников, и
   * серверная пагинация здесь добавила бы состояние, которым нечего окупить.
   */
  async findAll(now = new Date()): Promise<ContractView[]> {
    const rows = await this.contracts.find({
      relations: { account: true },
      order: { endDate: 'DESC', id: 'DESC' },
    });
    const today = todayIsoInZone(now, APP_TIME_ZONE);
    return rows.map((row) => this.toView(row, today));
  }

  /** Контракты одного сотрудника, свежие сверху. */
  async findForAccount(
    accountId: number,
    now = new Date(),
  ): Promise<ContractView[]> {
    const rows = await this.contracts.find({
      where: { accountId },
      relations: { account: true },
      order: { endDate: 'DESC', id: 'DESC' },
    });
    const today = todayIsoInZone(now, APP_TIME_ZONE);
    return rows.map((row) => this.toView(row, today));
  }

  /**
   * Контракт текущего сотрудника — тот, что важен прямо сейчас.
   *
   * Выбирается самый поздний по **фактическому** концу: у человека без
   * действующего контракта остаётся видимым последний закончившийся — именно его
   * и нужно увидеть, чтобы пойти в отдел кадров.
   *
   * Сортировать по плановому `endDate` нельзя: расторгнутый досрочно контракт
   * сохраняет прежнюю плановую дату, и та может быть позже конца нового,
   * действующего. Человеку, которому контракт до 31.12 расторгли в июле и тут же
   * оформили новый до 30.11, главная показала бы «Расторгнут» — ровно наоборот
   * тому, ради чего этот блок сделан.
   */
  async findMine(
    loginUsername: string,
    now = new Date(),
  ): Promise<ContractView | null> {
    const account = await this.accounts.findByLoginUsername(loginUsername);
    if (!account) return null;

    const contracts = await this.findForAccount(account.id, now);
    const byEffectiveEnd = [...contracts].sort((first, second) => {
      const ends = effectiveEndOf(second).localeCompare(effectiveEndOf(first));
      return ends !== 0 ? ends : second.id - first.id;
    });

    return byEffectiveEnd[0] ?? null;
  }

  async create(
    dto: CreateContractDto,
    createdByUserId: number,
    now = new Date(),
  ): Promise<ContractView> {
    this.assertOrder(dto.startDate, dto.endDate);

    const saved = await this.contracts.manager.transaction(async (manager) => {
      // Блокировка строки сотрудника, а не найденных контрактов: два
      // одновременных оформления (двойной тап по «Сохранить») вставляют РАЗНЫЕ
      // строки, и блокировать в них нечего — пересечение проскочило бы мимо
      // проверки. Общий для обоих писателей замок — сам сотрудник.
      const account = await manager.getRepository(Account).findOne({
        where: { id: dto.accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) {
        throw new NotFoundException('Сотрудник не найден');
      }

      const repository = manager.getRepository(EmploymentContract);
      const existing = await repository.find({
        where: { accountId: dto.accountId },
      });
      this.assertNoOverlap(existing, {
        start: dto.startDate,
        end: dto.endDate,
      });

      return repository.save(
        repository.create({
          accountId: dto.accountId,
          startDate: dto.startDate,
          endDate: dto.endDate,
          number: dto.number ?? null,
          note: dto.note ?? null,
          terminatedOn: null,
          terminationReason: null,
          lastNotifiedDaysLeft: null,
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

      await manager.getRepository(Account).findOne({
        where: { id: contract.accountId },
        lock: { mode: 'pessimistic_write' },
      });

      const startDate = dto.startDate ?? contract.startDate;
      const endDate = dto.endDate ?? contract.endDate;
      this.assertOrder(startDate, endDate);

      const siblings = (
        await repository.find({ where: { accountId: contract.accountId } })
      ).filter((row) => row.id !== id);
      this.assertNoOverlap(siblings, { start: startDate, end: endDate });

      const datesChanged =
        startDate !== contract.startDate || endDate !== contract.endDate;

      contract.startDate = startDate;
      contract.endDate = endDate;
      if (dto.number !== undefined) contract.number = dto.number;
      if (dto.note !== undefined) contract.note = dto.note;

      // Перенос срока обнуляет память о напоминаниях — и сотруднику, и
      // кадровику. Без этого продление ломало бы рассылку молча: контракту,
      // которому оставался день, записан порог «1», и после переноса на три
      // месяца ни один следующий порог уже не был бы меньше — ни один из двоих
      // не получил бы ни одного напоминания по новому сроку.
      if (datesChanged) {
        contract.lastNotifiedDaysLeft = null;
        contract.hrNotifiedDaysLeft = null;
      }

      return repository.save(contract);
    });

    return this.viewOf(saved.id, now);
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

  /** Запоминает отправленный сотруднику порог напоминания. */
  async markNotified(id: number, threshold: number): Promise<void> {
    await this.contracts.update({ id }, { lastNotifiedDaysLeft: threshold });
  }

  private async viewOf(id: number, now: Date): Promise<ContractView> {
    const row = await this.contracts.findOne({
      where: { id },
      relations: { account: true },
    });
    if (!row) {
      throw new NotFoundException('Контракт не найден');
    }
    return this.toView(row, todayIsoInZone(now, APP_TIME_ZONE));
  }

  private toView(row: EmploymentContract, todayIso: string): ContractView {
    return {
      id: row.id,
      accountId: row.accountId,
      fullName: row.account?.fullName ?? null,
      pin: row.account?.pin ?? null,
      position: row.account?.position ?? null,
      pssiName: row.account?.pssiName ?? '',
      isAccountActive: row.account?.isActive ?? false,
      number: row.number,
      startDate: row.startDate,
      endDate: row.endDate,
      terminatedOn: row.terminatedOn,
      terminationReason: row.terminationReason,
      note: row.note,
      status: contractStatusOf(row, todayIso),
      daysLeft: daysLeftOf(row, todayIso),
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
