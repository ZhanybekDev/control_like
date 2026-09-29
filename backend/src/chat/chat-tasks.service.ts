import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { compareCabinetNumbers } from '../cabinets/cabinets.service';
import { isUniqueViolation } from '../common/db.constants';
import {
  TASK_REMOVED,
  TASK_STATUS_CHANGED,
  TASK_UPDATED,
  type TaskChangedEvent,
  type TaskStatusChangedEvent,
} from '../common/domain-events';
import { chatTexts, type ChatTexts } from '../common/i18n/chat-texts';
import { APP_TIME_ZONE } from '../common/time.constants';
import { NotificationsService } from '../notifications/notifications.service';
import { Task } from '../tasks/task.entity';
import { TasksService } from '../tasks/tasks.service';
import {
  TELEGRAM_SENDER,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { ChatAccessService, type SeatedPerson } from './chat-access.service';
import {
  ChatDirectoryService,
  displayNameOf,
  type ChatPerson,
} from './chat-directory.service';
import { ChatViewsService, toCabinetRef } from './chat-views.service';
import { ChatConfig } from './chat.config';
import { ChatService } from './chat.service';
import type { SendTaskCardDto, SendTaskDto } from './dto/chat.inputs';
import type { CabinetRef, MessageView } from './dto/chat.views';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';

const taskLink = (taskId: number): string => `/tasks/${taskId}`;

/**
 * Задачи в тредах кабинетов.
 *
 * Задача уходит в тред карточкой — живой: карточка показывает задачу такой,
 * какая она сейчас, а не какой была при отправке. Поэтому каждая перемена
 * задачи (статус, правка, удаление) перерисовывает все её карточки, а смена
 * статуса ещё и оставляет в треде строку «кто и что сделал» — лента треда
 * должна рассказывать историю, а не только показывать итог.
 *
 * Задачи о тредах не знают: они публикуют события, этот сервис их слушает.
 */
@Injectable()
export class ChatTasksService {
  private readonly logger = new Logger(ChatTasksService.name);

  constructor(
    private readonly access: ChatAccessService,
    private readonly directory: ChatDirectoryService,
    private readonly chat: ChatService,
    private readonly views: ChatViewsService,
    private readonly tasks: TasksService,
    private readonly notifications: NotificationsService,
    private readonly config: ChatConfig,
    @Inject(TELEGRAM_SENDER) private readonly telegram: TelegramSender,
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(ChatRoom)
    private readonly rooms: Repository<ChatRoom>,
    @InjectRepository(Task)
    private readonly taskRows: Repository<Task>,
    @InjectRepository(Cabinet)
    private readonly cabinets: Repository<Cabinet>,
  ) {}

  /**
   * Новая задача сотруднику соседнего кабинета — задача и её карточка пишутся
   * одной транзакцией: карточка без задачи или задача без карточки были бы
   * хуже, чем честная ошибка.
   */
  async create(
    userId: number,
    peerCabinetId: number,
    dto: SendTaskDto,
  ): Promise<MessageView> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    const repeated = await this.sentBefore(room, actor, dto.clientId);
    if (repeated) return this.views.one(repeated);

    const assignee = await this.directory.person(dto.assigneeId);
    if (!assignee || assignee.cabinetId !== peerCabinetId) {
      throw new BadRequestException(
        'Исполнитель должен сидеть в кабинете, куда отправляется задача',
      );
    }
    const attachmentIds = dto.attachmentIds ?? [];
    await this.chat.ownUnsentAttachments(actor, attachmentIds);

    let message: ChatMessage;
    let task: Task;
    try {
      [task, message] = await this.db.transaction(async (manager) => {
        const created = await this.tasks.insert(manager, actor.userId, {
          assigneeId: assignee.userId,
          title: dto.title,
          description: dto.description,
          deadline: dto.deadline,
        });
        const card = await this.chat.post(
          room,
          {
            authorId: actor.userId,
            authorCabinetId: actor.cabinetId,
            clientId: dto.clientId,
            kind: 'task',
            body: created.title,
            taskId: created.id,
          },
          { attachmentIds, manager },
        );
        return [created, card] as const;
      });
    } catch (error) {
      // Повтор отправки обогнал первую попытку — вернуть записанное ею.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.sentBefore(room, actor, dto.clientId);
      if (!winner) throw error;
      return this.views.one(winner);
    }

    const view = await this.chat.published(room, message);
    this.chat.announceRead(room, actor, message.seq);
    void this.notifyAssigned(task, actor, assignee, room);
    return view;
  }

  /**
   * Карточка уже существующей задачи — со страницы задачи. Отправить её можно
   * тому, кого она касается: в кабинет исполнителя или выдавшего; в чужой
   * кабинет задача попала бы к людям, которые не могут с ней ничего сделать.
   */
  async sendCard(
    userId: number,
    peerCabinetId: number,
    dto: SendTaskCardDto,
  ): Promise<MessageView> {
    const actor = await this.access.seated(userId);
    const room = await this.access.roomWith(actor, peerCabinetId);
    const repeated = await this.sentBefore(room, actor, dto.clientId);
    if (repeated) return this.views.one(repeated);

    const task = await this.participantTask(actor, dto.taskId);
    if (!(await this.sidesCabinets(task)).has(peerCabinetId)) {
      throw new BadRequestException(
        'Карточку можно отправить только в кабинет исполнителя или выдавшего',
      );
    }

    let message: ChatMessage;
    try {
      message = await this.chat.post(room, {
        authorId: actor.userId,
        authorCabinetId: actor.cabinetId,
        clientId: dto.clientId,
        kind: 'task',
        body: task.title,
        taskId: task.id,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.sentBefore(room, actor, dto.clientId);
      if (!winner) throw error;
      return this.views.one(winner);
    }
    const view = await this.chat.published(room, message);
    this.chat.announceRead(room, actor, message.seq);
    return view;
  }

  /**
   * Куда карточку этой задачи можно отправить — кабинеты её сторон, кроме
   * своего: список для выбора на странице задачи, чтобы не предлагать то,
   * что сервер всё равно отклонит.
   */
  async cardTargets(userId: number, taskId: number): Promise<CabinetRef[]> {
    const actor = await this.access.seated(userId);
    const task = await this.participantTask(actor, taskId);
    const ids = [...(await this.sidesCabinets(task))].filter(
      (id) => id !== actor.cabinetId,
    );
    if (ids.length === 0) return [];
    const cabinets = await this.cabinets.find({ where: { id: In(ids) } });
    return cabinets
      .map(toCabinetRef)
      .sort((a, b) => compareCabinetNumbers(a.number, b.number));
  }

  @OnEvent(TASK_STATUS_CHANGED, { async: true })
  async onStatusChanged(event: TaskStatusChangedEvent): Promise<void> {
    try {
      const task = await this.taskRows.findOne({ where: { id: event.taskId } });
      // Удалили сразу после смены статуса — карточки перерисует удаление.
      if (!task) return;
      const actor = await this.directory.person(event.actorId);
      const actorName = actor ? displayNameOf(actor) : '—';

      const cards = await this.cardsOf(task.id);
      const rooms = await this.roomsOf(cards);
      for (const room of rooms.values()) {
        const line = await this.chat.post(room, {
          authorId: null,
          authorCabinetId: null,
          clientId: randomUUID(),
          kind: 'system',
          body: '',
          payload: {
            event: 'task_status',
            taskId: task.id,
            taskTitle: task.title,
            status: task.status,
            actorName,
          },
        });
        await this.chat.published(room, line);
      }
      await this.redraw(cards, rooms);
      await this.notifyStatus(task, event.actorId, actorName);
    } catch (error) {
      this.logger.error(
        `Смена статуса задачи #${event.taskId} не отражена в тредах`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @OnEvent(TASK_UPDATED, { async: true })
  async onTaskUpdated(event: TaskChangedEvent): Promise<void> {
    await this.redrawCardsOf(event.taskId, 'Правка');
  }

  @OnEvent(TASK_REMOVED, { async: true })
  async onTaskRemoved(event: TaskChangedEvent): Promise<void> {
    await this.redrawCardsOf(event.taskId, 'Удаление');
  }

  private async redrawCardsOf(taskId: number, what: string): Promise<void> {
    try {
      const cards = await this.cardsOf(taskId);
      await this.redraw(cards, await this.roomsOf(cards));
    } catch (error) {
      this.logger.error(
        `${what} задачи #${taskId}: карточки в тредах не обновлены`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async participantTask(
    actor: SeatedPerson,
    taskId: number,
  ): Promise<Task> {
    const task = await this.taskRows.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException(`Задание #${taskId} не найдено`);
    }
    const participants = [task.assigneeId, task.createdById, task.assignedById];
    if (!participants.includes(actor.userId)) {
      throw new ForbiddenException('Нет доступа к этому заданию');
    }
    return task;
  }

  /** Кабинеты, где сидят исполнитель и выдавший. */
  private async sidesCabinets(task: Task): Promise<Set<number>> {
    const sides = await Promise.all([
      this.directory.person(task.assigneeId),
      this.directory.person(task.assignedById),
    ]);
    return new Set(
      sides.flatMap((side) =>
        side && side.cabinetId !== null ? [side.cabinetId] : [],
      ),
    );
  }

  private sentBefore(
    room: ChatRoom,
    actor: SeatedPerson,
    clientId: string,
  ): Promise<ChatMessage | null> {
    return this.messages.findOne({
      where: { roomId: room.id, authorId: actor.userId, clientId },
    });
  }

  private cardsOf(taskId: number): Promise<ChatMessage[]> {
    return this.messages.find({
      where: { taskId, kind: 'task', deletedAt: IsNull() },
    });
  }

  private async roomsOf(cards: ChatMessage[]): Promise<Map<number, ChatRoom>> {
    const ids = [...new Set(cards.map((card) => card.roomId))];
    if (ids.length === 0) return new Map();
    const rooms = await this.rooms.find({ where: { id: In(ids) } });
    return new Map(rooms.map((room) => [room.id, room]));
  }

  private async redraw(
    cards: ChatMessage[],
    rooms: Map<number, ChatRoom>,
  ): Promise<void> {
    for (const card of cards) {
      const room = rooms.get(card.roomId);
      if (room) await this.chat.updated(room, card);
    }
  }

  /**
   * Исполнителю — сразу и в колокольчик, и в Telegram: задача — это
   * поручение со сроком, и ждать, пока человек сам заглянет в чат, нельзя.
   * Не бросает: задача уже записана, сбой доставки — в лог.
   */
  private async notifyAssigned(
    task: Task,
    actor: SeatedPerson,
    assignee: ChatPerson,
    room: ChatRoom,
  ): Promise<void> {
    const texts = chatTexts(assignee.language);
    const title = texts.taskAssignedTitle(displayNameOf(actor));
    const deadline = deadlineLine(task.deadline, assignee.language, texts);
    try {
      await this.notifications.push({
        userId: assignee.userId,
        kind: 'task_assigned',
        groupKey: null,
        title,
        body: `${task.title} · ${deadline}`,
        link: taskLink(task.id),
        roomId: room.id,
      });
    } catch (error) {
      this.logger.error(
        `Уведомление о задаче #${task.id} исполнителю не записано`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    // Кнопка откроет тред, куда пришла карточка, — со стороны исполнителя это
    // кабинет выдавшего.
    const peer = await this.cabinets.findOne({
      where: { id: actor.cabinetId },
    });
    await this.telegramAssigned(task, assignee, texts, peer?.number ?? null, [
      title,
      '',
      `«${task.title}»`,
      ...(task.description.trim() ? [task.description.trim()] : []),
      deadline,
    ]);
  }

  private async telegramAssigned(
    task: Task,
    assignee: ChatPerson,
    texts: ChatTexts,
    peerCabinetNumber: string | null,
    lines: string[],
  ): Promise<void> {
    if (assignee.telegramChatId === null) {
      this.logger.warn(
        `Задача #${task.id}: у исполнителя ${assignee.userId} нет чата с ботом — в Telegram не отправлено`,
      );
      return;
    }
    if (!this.telegram.isConfigured()) {
      this.logger.warn(
        `Задача #${task.id}: бот не настроен — в Telegram не отправлено`,
      );
      return;
    }
    try {
      const button = this.config.telegramButton(texts.OPEN_BUTTON, {
        sitePath: taskLink(task.id),
        peerCabinetNumber,
      });
      const result = await this.telegram.sendReminders([
        {
          chatId: assignee.telegramChatId,
          text: lines.join('\n'),
          ...(button ? { button } : {}),
        },
      ]);
      if (result.failed > 0) {
        this.logger.warn(
          `Задача #${task.id}: Telegram не принял сообщение исполнителю ${assignee.userId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Задача #${task.id}: отправка в Telegram сорвалась`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * О новом статусе — другой стороне задачи: исполнитель сдвинул — узнаёт
   * выдавший, выдавший принял — узнаёт исполнитель. Строки одной задачи
   * склеиваются, пока не прочитаны.
   */
  private async notifyStatus(
    task: Task,
    actorId: number,
    actorName: string,
  ): Promise<void> {
    const recipients = [
      ...new Set([task.assigneeId, task.assignedById]),
    ].filter((userId) => userId !== actorId);
    for (const userId of recipients) {
      const person = await this.directory.person(userId);
      if (!person) continue;
      const texts = chatTexts(person.language);
      await this.notifications.push({
        userId,
        kind: 'task_status',
        groupKey: `task:${task.id}`,
        title: texts.taskStatusTitle(actorName),
        body: texts.previewTaskStatus(
          task.title,
          texts.taskStatusLabel(task.status),
        ),
        link: taskLink(task.id),
      });
    }
  }
}

/** «Срок: 01.10.2026» — день по Бишкеку: срок задачи — это конец дня. */
function deadlineLine(
  deadline: Date | null,
  language: string,
  texts: ChatTexts,
): string {
  if (deadline === null) return texts.TASK_NO_DEADLINE;
  const date = new Intl.DateTimeFormat(language === 'ky' ? 'ky-KG' : 'ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(deadline);
  return texts.taskDeadline(date);
}
