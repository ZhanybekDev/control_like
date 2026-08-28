import { Injectable } from '@nestjs/common';
import { MAILINGS } from '../auth/permissions';
import {
  CustomMailingService,
  type CustomMailingView,
} from './custom-mailing.service';
import {
  MailingSchedulesService,
  type ScheduleView,
} from './mailing-schedules.service';
import {
  MailingTemplatesService,
  type TemplateView,
} from './mailing-templates.service';

/**
 * Почему у строки нет времени отправки.
 *
 * `time` — уходит в заданный час; `shift-schedule` — время своё у каждого
 * подразделения и живёт в «Графиках смен»; `manual` — отправляется кнопкой.
 * Четвёртого значения нет: каждое здесь имеет своего производителя, иначе
 * интерфейс обрабатывал бы случай, который не наступает.
 */
export type MailingTrigger = 'time' | 'shift-schedule' | 'manual';

export interface MailingRow {
  /** Ключ строки: код рассылки у встроенной, `custom:<id>` у своей. */
  id: string;
  kind: 'builtin' | 'custom';
  name: string;
  hint: string;
  /** У договоров их два — сводка и адресное предупреждение; у остальных один. */
  texts: TemplateView[];
  schedule: ScheduleView | null;
  trigger: MailingTrigger;
  /** Статус, счётчики и аудитория своей рассылки; у встроенной — null. */
  custom: CustomMailingView | null;
}

/** Рассылки, которые уходят по графику смен подразделения, а не по своему часу. */
const BY_SHIFT_SCHEDULE = new Set(['mail.checkin', 'mail.workday_end']);

/**
 * Единый список рассылок.
 *
 * Одна сущность на экране — одна строка здесь. До этого текст, расписание и свои
 * рассылки жили тремя отдельными списками, и администратору приходилось держать
 * в голове, что «письмо» — это три разные вкладки.
 *
 * Служба только читает. Пишут по-прежнему специализированные маршруты: текст
 * правится там, где живут подстановки, время — там, где живёт каталог часов.
 */
@Injectable()
export class MailingsOverviewService {
  constructor(
    private readonly templates: MailingTemplatesService,
    private readonly schedules: MailingSchedulesService,
    private readonly custom: CustomMailingService,
  ) {}

  async list(): Promise<MailingRow[]> {
    const texts = this.templates.list();
    const schedules = new Map(
      this.schedules.list().map((schedule) => [schedule.mailing, schedule]),
    );

    // Встроенные идут первыми и в порядке каталога: они есть всегда и служат
    // опорой списка, а свои появляются и исчезают.
    const builtin: MailingRow[] = MAILINGS.map((mailing) => {
      const schedule = schedules.get(mailing.code) ?? null;
      return {
        id: mailing.code,
        kind: 'builtin',
        name: mailing.name,
        hint: mailing.hint,
        texts: texts.filter((text) => text.mailing === mailing.code),
        schedule,
        trigger: triggerOf(mailing.code, schedule),
        custom: null,
      };
    });

    const own = (await this.custom.findAll()).map(
      (mailing): MailingRow => ({
        id: `custom:${mailing.id}`,
        kind: 'custom',
        name: mailing.title,
        hint: 'Своя рассылка: текст, получателей и время задаёте вы.',
        texts: [],
        schedule: null,
        trigger: mailing.scheduledAt === null ? 'manual' : 'time',
        custom: mailing,
      }),
    );

    return [...builtin, ...own];
  }
}

function triggerOf(
  code: string,
  schedule: ScheduleView | null,
): MailingTrigger {
  if (BY_SHIFT_SCHEDULE.has(code)) return 'shift-schedule';
  return schedule ? 'time' : 'manual';
}
