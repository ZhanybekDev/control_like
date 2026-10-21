import { NotificationChannelService } from '../notifications/notification-channel.service';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import { APP_TIME_ZONE, instantFromZoned } from '../common/time.constants';
import {
  CustomMailing,
  type CustomMailingStatus,
} from './entities/custom-mailing.entity';
import { MailingRecipientsService } from './mailing-recipients.service';

export interface CustomMailingView {
  id: number;
  title: string;
  body: string;
  audienceKind: 'all' | 'filtered';
  roleCodes: string[];
  subdivisions: string[];
  status: CustomMailingStatus;
  scheduledAt: string | null;
  sentAt: string | null;
  audienceCount: number;
  reachableCount: number;
  sentCount: number;
  failedCount: number;
  createdAt: string;
}

export interface SaveMailingInput {
  title: string;
  body: string;
  audienceKind: 'all' | 'filtered';
  roleCodes: string[];
  subdivisions: string[];
  /** Дата и время как их ввёл человек: момент из них собирается по зоне приложения. */
  scheduledDate: string | null;
  scheduledTime: string | null;
}

interface CleanMailing {
  title: string;
  body: string;
  audienceKind: 'all' | 'filtered';
  roleCodes: string[];
  subdivisions: string[];
  scheduledAt: Date | null;
}

/** Статусы, из которых рассылку ещё можно править, отправить или удалить. */
const EDITABLE: CustomMailingStatus[] = ['draft', 'scheduled'];

@Injectable()
export class CustomMailingService implements OnModuleInit {
  private readonly logger = new Logger(CustomMailingService.name);

  constructor(
    @InjectRepository(CustomMailing)
    private readonly mailings: Repository<CustomMailing>,
    private readonly recipients: MailingRecipientsService,
    @Inject(NotificationChannelService)
    private readonly sender: NotificationChannelService,
  ) {}

  /**
   * Разбор завалов после перезапуска.
   *
   * Строка в `sending` — это отправка, прерванная на полуслове: контейнер
   * пересобирается каждым деплоем, и попасть в это окно можно. Сама по себе она
   * не выберется: ни крон, ни кнопка такой статус не берут.
   *
   * Дослать автоматически нельзя — неизвестно, сколько успело уйти, и повтор
   * означал бы второе письмо тем, кто его уже получил. Возвращаем в черновики и
   * говорим об этом в логе: решение за человеком.
   */
  async onModuleInit(): Promise<void> {
    const stuck = await this.mailings.update(
      { status: 'sending' },
      { status: 'draft', scheduledAt: null },
    );
    if (stuck.affected && stuck.affected > 0) {
      this.logger.warn(
        `Прервана отправка ${stuck.affected} рассылок — возвращены в черновики. Часть писем могла уйти: проверьте, прежде чем отправлять снова`,
      );
    }
  }

  async findAll(): Promise<CustomMailingView[]> {
    const rows = await this.mailings.find({ order: { createdAt: 'DESC' } });
    return rows.map((row) => toView(row));
  }

  async create(
    input: SaveMailingInput,
    authorUserId: number,
  ): Promise<CustomMailingView> {
    const clean = this.validate(input);
    const saved = await this.mailings.save(
      this.mailings.create({
        ...clean,
        status: clean.scheduledAt === null ? 'draft' : 'scheduled',
        createdById: authorUserId,
      }),
    );
    return toView(saved);
  }

  async update(
    id: number,
    input: SaveMailingInput,
  ): Promise<CustomMailingView> {
    const mailing = await this.getEditable(id);
    const clean = this.validate(input);
    Object.assign(mailing, clean, {
      status: clean.scheduledAt === null ? 'draft' : 'scheduled',
    });
    return toView(await this.mailings.save(mailing));
  }

  async remove(id: number): Promise<void> {
    const mailing = await this.getEditable(id);
    await this.mailings.delete(mailing.id);
  }

  /** Снимает время отправки: несостоявшаяся отправка — снова черновик, а не отдельное событие. */
  async cancel(id: number): Promise<CustomMailingView> {
    const mailing = await this.getOrThrow(id);
    if (mailing.status !== 'scheduled') {
      throw new ConflictException(
        'Отменить можно только запланированную рассылку',
      );
    }
    mailing.status = 'draft';
    mailing.scheduledAt = null;
    return toView(await this.mailings.save(mailing));
  }

  /**
   * Отправка по кнопке.
   *
   * Аудитория считается ДО захвата статуса: если получателей нет, человек должен
   * получить внятный отказ и возможность поправить выбор, а не рассылку в
   * состоянии «отправлена нулю адресатов».
   */
  async sendNow(id: number): Promise<CustomMailingView> {
    const mailing = await this.getOrThrow(id);
    if (!EDITABLE.includes(mailing.status)) {
      throw new ConflictException('Эта рассылка уже отправлена');
    }
    this.assertBotConfigured();

    const audience = await this.audienceOf(mailing);
    if (audience.length === 0) {
      throw new BadRequestException(
        'Получателей нет: под выбранные роли и подразделения не подходит ни один активный сотрудник',
      );
    }

    const claimed = await this.claim(mailing.id, EDITABLE);
    if (!claimed) {
      throw new ConflictException('Рассылка уже отправляется');
    }
    return toView(await this.deliver(mailing, audience));
  }

  /**
   * Крон: всё, чьё время наступило и что всё ещё ждёт.
   *
   * Условие «время наступило», а не «время равно текущей минуте» — иначе тик,
   * пришедшийся на перезапуск контейнера, потерял бы рассылку навсегда. После
   * простоя она уходит на первом же тике.
   */
  async dispatchDue(now: Date): Promise<number> {
    const due = await this.mailings.find({
      where: { status: 'scheduled', scheduledAt: LessThanOrEqual(now) },
      order: { scheduledAt: 'ASC' },
    });
    if (due.length === 0) return 0;

    if (!this.sender.isConfigured()) {
      // Локально токен пуст намеренно, но если рассылка назначена и время
      // пришло — молчать нельзя: на проде это означало бы, что письма не идут.
      this.logger.warn(
        `Telegram-бот не настроен — ${due.length} рассылок ждут отправки`,
      );
      return 0;
    }

    let sent = 0;
    for (const mailing of due) {
      // Каждая рассылка отвечает за себя: упавшая не должна задерживать
      // остальные, иначе одна сломанная строка заблокировала бы очередь на
      // каждом тике. `deliver` уже вернул её в прежний статус — повторим на
      // следующем тике.
      try {
        if (await this.dispatchOne(mailing)) sent += 1;
      } catch (error) {
        this.logger.error(
          `Рассылка «${mailing.title}» (#${mailing.id}) не ушла по расписанию`,
          error,
        );
      }
    }
    return sent;
  }

  private async dispatchOne(mailing: CustomMailing): Promise<boolean> {
    const claimed = await this.claim(mailing.id, ['scheduled']);
    if (!claimed) return false;

    const audience = await this.audienceOf(mailing);
    if (audience.length === 0) {
      // Роль удалили или людей отключили уже после планирования. Оставить
      // строку в `scheduled` нельзя — крон дёргал бы её каждую минуту; статус
      // закрывается, а нули в счётчиках видны на странице.
      this.logger.warn(
        `Рассылка «${mailing.title}» (#${mailing.id}): получателей не нашлось`,
      );
      await this.finish(mailing, 0, 0, 0, 0);
      return false;
    }

    await this.deliver(mailing, audience);
    return true;
  }

  private async deliver(
    mailing: CustomMailing,
    audience: {
      accountId: number;
      chatId: string | null;
      pushEnabled?: boolean;
    }[],
  ): Promise<CustomMailing> {
    const reachable = audience.filter((member) => this.sender.canReach(member));

    let result: { sent: number; failed: number };
    try {
      result = await this.sender.sendReminders(
        reachable.map((member) => ({
          accountId: member.accountId,
          chatId: member.chatId,
          text: mailing.body,
          title: mailing.title,
        })),
      );
    } catch (error) {
      // Отправка не состоялась — возвращаем в очередь, иначе строка осталась бы
      // в `sending` навсегда и не досталась бы ни крону, ни кнопке.
      await this.mailings.update(mailing.id, {
        status: mailing.scheduledAt === null ? 'draft' : 'scheduled',
      });
      this.logger.error(
        `Рассылка «${mailing.title}» (#${mailing.id}) не ушла`,
        error,
      );
      throw error;
    }

    try {
      return await this.finish(
        mailing,
        audience.length,
        reachable.length,
        result.sent,
        result.failed,
      );
    } catch (error) {
      // Письма УЖЕ у людей, не записался только итог. Вернуть строку в очередь
      // здесь значило бы отправить то же самое всей компании ещё раз — хуже
      // этого ничего нет. Строка остаётся в `sending`: её видно на странице, и
      // администратор решит, что с ней делать.
      this.logger.error(
        `Рассылка «${mailing.title}» (#${mailing.id}) ушла (${result.sent} из ${reachable.length}), но итог не записан`,
        error,
      );
      throw error;
    }
  }

  private async finish(
    mailing: CustomMailing,
    audienceCount: number,
    reachableCount: number,
    sentCount: number,
    failedCount: number,
  ): Promise<CustomMailing> {
    Object.assign(mailing, {
      status: 'sent' satisfies CustomMailingStatus,
      sentAt: new Date(),
      audienceCount,
      reachableCount,
      sentCount,
      failedCount,
    });
    return this.mailings.save(mailing);
  }

  /**
   * Перевод в «отправляется» одним запросом.
   *
   * Крон и кнопка могут прийти в одну секунду. Выигрывает тот, чей `UPDATE`
   * затронул строку; проигравший видит `affected === 0` и не шлёт ничего —
   * сотрудники не получают одно и то же письмо дважды.
   */
  private async claim(
    id: number,
    from: CustomMailingStatus[],
  ): Promise<boolean> {
    const result = await this.mailings.update(
      { id, status: In(from) },
      { status: 'sending' },
    );
    return result.affected === 1;
  }

  private audienceOf(
    mailing: CustomMailing,
  ): Promise<
    { accountId: number; chatId: string | null; pushEnabled?: boolean }[]
  > {
    return this.recipients.audienceFor(
      mailing.audienceKind === 'all'
        ? { roleCodes: [], subdivisions: [] }
        : { roleCodes: mailing.roleCodes, subdivisions: mailing.subdivisions },
    );
  }

  private assertBotConfigured(): void {
    if (!this.sender.isConfigured()) {
      throw new ServiceUnavailableException(
        'Telegram-бот не настроен (нет токена) — отправить рассылку нельзя',
      );
    }
  }

  private validate(input: SaveMailingInput): CleanMailing {
    const title = input.title.trim();
    const body = input.body.trim();
    if (title.length === 0) {
      throw new BadRequestException('Название рассылки не может быть пустым');
    }
    if (body.length === 0) {
      throw new BadRequestException('Текст рассылки не может быть пустым');
    }

    const roleCodes = unique(input.roleCodes);
    const subdivisions = unique(input.subdivisions);
    // Пустой набор — это «никого», а не «всем»: чтобы написать всем, есть
    // отдельный явный выбор. Иначе снятая по недосмотру галочка отправляла бы
    // письмо всей организации.
    if (
      input.audienceKind === 'filtered' &&
      roleCodes.length === 0 &&
      subdivisions.length === 0
    ) {
      throw new BadRequestException(
        'Выберите хотя бы одну роль или подразделение — либо отправьте всем сотрудникам',
      );
    }

    return {
      title,
      body,
      audienceKind: input.audienceKind,
      roleCodes: input.audienceKind === 'all' ? [] : roleCodes,
      subdivisions: input.audienceKind === 'all' ? [] : subdivisions,
      scheduledAt: this.scheduledMoment(input),
    };
  }

  /**
   * Момент отправки из введённых человеком даты и времени.
   *
   * Зона — приложения, а не браузера: «19:00» значит 19:00 в Бишкеке, откуда бы
   * администратор ни зашёл. Половина ввода (дата без времени или наоборот) —
   * ошибка, а не «подставим полночь»: подставленное значение отправило бы письмо
   * не тогда, когда человек рассчитывал.
   */
  private scheduledMoment(input: SaveMailingInput): Date | null {
    const { scheduledDate, scheduledTime } = input;
    if (scheduledDate === null && scheduledTime === null) return null;
    if (scheduledDate === null || scheduledTime === null) {
      throw new BadRequestException(
        'Для отправки по расписанию нужны и дата, и время',
      );
    }

    const moment = instantFromZoned(
      scheduledDate,
      scheduledTime,
      APP_TIME_ZONE,
    );
    if (moment.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Время отправки уже прошло — выберите будущее время',
      );
    }
    return moment;
  }

  private async getOrThrow(id: number): Promise<CustomMailing> {
    const mailing = await this.mailings.findOneBy({ id });
    if (!mailing) {
      throw new NotFoundException(`Рассылка ${id} не найдена`);
    }
    return mailing;
  }

  private async getEditable(id: number): Promise<CustomMailing> {
    const mailing = await this.getOrThrow(id);
    if (!EDITABLE.includes(mailing.status)) {
      throw new ConflictException(
        'Отправленная рассылка остаётся историей: её нельзя изменить или удалить',
      );
    }
    return mailing;
  }
}

const unique = (values: string[]): string[] => [
  ...new Set(values.map((value) => value.trim()).filter((value) => value)),
];

function toView(row: CustomMailing): CustomMailingView {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    audienceKind: row.audienceKind,
    roleCodes: row.roleCodes,
    subdivisions: row.subdivisions,
    status: row.status,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    sentAt: row.sentAt?.toISOString() ?? null,
    audienceCount: row.audienceCount,
    reachableCount: row.reachableCount,
    sentCount: row.sentCount,
    failedCount: row.failedCount,
    createdAt: row.createdAt.toISOString(),
  };
}
