import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { APP_TIME_ZONE, timeInZone } from '../common/time.constants';
import { MailingSchedule } from './entities/mailing-schedule.entity';
import {
  SCHEDULABLE_MAILINGS,
  TIME_PATTERN,
  schedulableMailing,
  type SchedulableMailing,
} from './mailing-schedules.catalog';

export interface ScheduleView {
  mailing: string;
  name: string;
  hint: string;
  /** Во сколько уходит сейчас. */
  sendAt: string;
  /** Время из каталога — к нему возвращает «Вернуть исходное». */
  defaultTime: string;
  custom: boolean;
}

/**
 * Во сколько уходят системные письма.
 *
 * Кэш в памяти со сбросом на записи — как в текстах писем и настройках. Время
 * спрашивают четыре крона каждую минуту, и ходить за ним в базу шестьдесят раз
 * в час незачем.
 */
@Injectable()
export class MailingSchedulesService implements OnModuleInit {
  private readonly custom = new Map<string, string>();

  constructor(
    @InjectRepository(MailingSchedule)
    private readonly schedules: Repository<MailingSchedule>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.reload();
  }

  timeOf(mailing: string): string {
    const known = this.mailingOrThrow(mailing);
    return this.custom.get(known.mailing) ?? known.defaultTime;
  }

  /**
   * Наступило ли настроенное время сегодня.
   *
   * Отвечает ровно на этот вопрос и ни на какой другой. Знать, отправляли ли
   * уже, эта служба не может: у поздравлений и договоров отметка дневная, у
   * сбора — МЕСЯЧНАЯ, и общая проверка «сегодня не слали» заставила бы сбор
   * объявляться каждый день. Свою отметку каждый сервис проверяет сам.
   *
   * Сравнение строковое: `timeInZone` отдаёт `ЧЧ:ММ` с ведущим нулём, поэтому
   * «09:30» ≥ «09:00» без разбора в числа.
   *
   * Условие «уже наступило», а не «ровно сейчас»: тик, пришедшийся на
   * перезапуск контейнера, иначе пропустил бы рассылку на весь день.
   */
  timePassed(mailing: string, now: Date): boolean {
    return timeInZone(now, APP_TIME_ZONE) >= this.timeOf(mailing);
  }

  list(): ScheduleView[] {
    return SCHEDULABLE_MAILINGS.map((mailing) => this.viewOf(mailing));
  }

  async save(mailing: string, sendAt: string): Promise<ScheduleView> {
    const known = this.mailingOrThrow(mailing);
    const trimmed = sendAt.trim();
    // Пустое поле — это «вернуть исходное»: письмо без времени отправки не
    // существует, и молча подставлять полночь было бы хуже отказа.
    if (trimmed.length === 0) {
      return this.reset(mailing);
    }
    if (!TIME_PATTERN.test(trimmed)) {
      throw new BadRequestException(
        `Время отправки указывается как ЧЧ:ММ, например 09:30. Получено: "${trimmed}"`,
      );
    }

    await this.schedules.save(
      this.schedules.create({ mailing: known.mailing, sendAt: trimmed }),
    );
    await this.reload();
    return this.viewOf(known);
  }

  /** Возврат к времени из каталога: строка удаляется, а не затирается им. */
  async reset(mailing: string): Promise<ScheduleView> {
    const known = this.mailingOrThrow(mailing);
    await this.schedules.delete(known.mailing);
    await this.reload();
    return this.viewOf(known);
  }

  private async reload(): Promise<void> {
    const rows = await this.schedules.find();
    this.custom.clear();
    for (const row of rows) {
      this.custom.set(row.mailing, row.sendAt);
    }
  }

  private viewOf(mailing: SchedulableMailing): ScheduleView {
    return {
      mailing: mailing.mailing,
      name: mailing.name,
      hint: mailing.hint,
      sendAt: this.custom.get(mailing.mailing) ?? mailing.defaultTime,
      defaultTime: mailing.defaultTime,
      custom: this.custom.has(mailing.mailing),
    };
  }

  private mailingOrThrow(code: string): SchedulableMailing {
    const mailing = schedulableMailing(code);
    if (!mailing) {
      throw new NotFoundException(
        `У рассылки "${code}" нет настраиваемого времени отправки`,
      );
    }
    return mailing;
  }
}
