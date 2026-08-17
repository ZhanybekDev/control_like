import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AttendanceConfig } from './attendance.config';
import { ShiftSchedule } from './entities/shift-schedule.entity';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_AUTO_CLOSE_HOURS = 24;

/** Действующие правила подразделения — с подставленными значениями по умолчанию. */
export interface EffectiveSchedule {
  subdivision: string;
  workdayStart: string;
  workdayEnd: string;
  autoCloseHours: number;
  /** Есть ли своя строка, или подразделение работает по общим значениям. */
  configured: boolean;
}

export interface ScheduleInput {
  workdayStart: string;
  workdayEnd: string;
  autoCloseHours: number;
}

@Injectable()
export class ShiftScheduleService {
  constructor(
    @InjectRepository(ShiftSchedule)
    private readonly schedules: Repository<ShiftSchedule>,
    private readonly config: AttendanceConfig,
  ) {}

  findAll(): Promise<ShiftSchedule[]> {
    return this.schedules.find({ order: { subdivision: 'ASC' } });
  }

  /**
   * Правила для подразделения.
   *
   * Нет своей строки — работают общие значения из окружения, и это помечено флагом
   * `configured: false`, чтобы интерфейс мог честно сказать «по умолчанию», а не делать
   * вид, что настройка задана.
   */
  async effectiveFor(subdivision: string | null): Promise<EffectiveSchedule> {
    const row =
      subdivision === null
        ? null
        : await this.schedules.findOne({ where: { subdivision } });

    if (row === null) {
      return {
        subdivision: subdivision ?? '',
        workdayStart: this.config.workdayStart,
        workdayEnd: this.config.defaultWorkdayEnd,
        autoCloseHours: this.config.autoCloseHours,
        configured: false,
      };
    }

    return {
      subdivision: row.subdivision,
      workdayStart: row.workdayStart,
      workdayEnd: row.workdayEnd,
      autoCloseHours: row.autoCloseHours,
      configured: true,
    };
  }

  /** Создать или обновить график подразделения. */
  async upsert(
    subdivision: string,
    input: ScheduleInput,
  ): Promise<ShiftSchedule> {
    const name = subdivision.trim();
    if (name === '') {
      throw new BadRequestException(
        'Название подразделения не может быть пустым.',
      );
    }
    this.validate(input);

    const existing = await this.schedules.findOne({
      where: { subdivision: name },
    });
    const row = existing ?? this.schedules.create({ subdivision: name });

    row.workdayStart = input.workdayStart;
    row.workdayEnd = input.workdayEnd;
    row.autoCloseHours = input.autoCloseHours;

    return this.schedules.save(row);
  }

  async remove(subdivision: string): Promise<void> {
    const result = await this.schedules.delete({ subdivision });
    if (result.affected === 0) {
      throw new NotFoundException('График для этого подразделения не задан.');
    }
  }

  private validate(input: ScheduleInput): void {
    for (const [field, value] of [
      ['Начало смены', input.workdayStart],
      ['Конец смены', input.workdayEnd],
    ] as const) {
      if (!TIME_PATTERN.test(value)) {
        throw new BadRequestException(
          `${field}: ожидается время в формате ЧЧ:ММ.`,
        );
      }
    }

    // Конец раньше начала — это ночная смена; она не поддерживается и молча дала бы
    // напоминание «смена ещё открыта» до начала дня.
    if (input.workdayEnd <= input.workdayStart) {
      throw new BadRequestException('Конец смены должен быть позже начала.');
    }

    if (
      !Number.isInteger(input.autoCloseHours) ||
      input.autoCloseHours <= 0 ||
      input.autoCloseHours > MAX_AUTO_CLOSE_HOURS
    ) {
      throw new BadRequestException(
        `Автозакрытие: целое число часов от 1 до ${MAX_AUTO_CLOSE_HOURS}.`,
      );
    }
  }
}
