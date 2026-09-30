import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { Task } from '../tasks/task.entity';
import {
  ChatDirectoryService,
  displayNameOf,
  type ChatPerson,
} from './chat-directory.service';
import type {
  AttachmentView,
  CabinetRef,
  MessageView,
  PersonRef,
  ReplyPreview,
  TaskCardView,
} from './dto/chat.views';
import type { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatMessageAttachment } from './entities/chat-message-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';

// Цитата в ответе — начало сообщения, а не всё оно: полный текст есть по
// клику, а длинная простыня в пузыре ответа съедала бы экран.
const REPLY_PREVIEW_CHARS = 140;

/**
 * Вложение для клиента. Размеры, тип и превью берутся у готового файла, а
 * пока его нет — у загрузки: столько прислали, и столько ещё обрабатывается.
 * Файл загружается вместе с вложением (`relations: { file: true }`), и
 * забытая связь — ошибка, а не «файла нет».
 */
export function toAttachmentView(attachment: ChatAttachment): AttachmentView {
  const file = attachment.file;
  if (attachment.fileId !== null && !file) {
    throw new Error(`Вложение ${attachment.id} прочитано без своего файла`);
  }
  return {
    id: attachment.id,
    kind: attachment.kind,
    status: attachment.status,
    mime: file ? file.mime : attachment.mime,
    size: file ? file.size : attachment.size,
    name: attachment.originalName,
    width: file ? file.width : null,
    height: file ? file.height : null,
    durationMs: file ? file.durationMs : null,
    hasThumb: file ? file.thumbKey !== null : false,
    hasPoster: file ? file.posterKey !== null : false,
    failureReason: attachment.failureReason,
  };
}

export function toPersonRef(person: ChatPerson): PersonRef {
  return {
    userId: person.userId,
    name: displayNameOf(person),
    accountId: person.accountId,
    hasAvatar: person.hasAvatar,
  };
}

export function toCabinetRef(cabinet: Cabinet): CabinetRef {
  return { id: cabinet.id, number: cabinet.number, name: cabinet.name };
}

/**
 * Собирает сообщения для клиента: авторы, вложения, цитаты и карточки задач —
 * по одному запросу на каждый вид, сколько бы сообщений ни пришло.
 */
@Injectable()
export class ChatViewsService {
  constructor(
    private readonly directory: ChatDirectoryService,
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
    @InjectRepository(ChatMessageAttachment)
    private readonly links: Repository<ChatMessageAttachment>,
    @InjectRepository(Task)
    private readonly tasks: Repository<Task>,
  ) {}

  async one(message: ChatMessage): Promise<MessageView> {
    const [view] = await this.many([message]);
    return view;
  }

  async many(messages: ChatMessage[]): Promise<MessageView[]> {
    if (messages.length === 0) return [];

    const ids = messages.map((message) => message.id);
    const replyIds = unique(messages.map((message) => message.replyToId));
    const taskIds = unique(messages.map((message) => message.taskId));

    const [attachmentsByMessage, replyAttachments, replies, tasks] =
      await Promise.all([
        this.attachmentsOf(ids),
        this.attachmentsOf(replyIds),
        replyIds.length
          ? this.messages.find({ where: { id: In(replyIds) } })
          : Promise.resolve([]),
        taskIds.length
          ? this.tasks.find({ where: { id: In(taskIds) } })
          : Promise.resolve([]),
      ]);

    const people = await this.directory.people(
      [
        ...messages.flatMap((message) => [
          message.authorId,
          message.forwardOriginAuthorId,
        ]),
        ...replies.map((reply) => reply.authorId),
        ...tasks.flatMap((task) => [
          task.assigneeId,
          task.assignedById,
          task.createdById,
        ]),
      ].filter((id): id is number => id !== null),
    );

    const repliesById = new Map(replies.map((reply) => [reply.id, reply]));
    const tasksById = new Map(tasks.map((task) => [task.id, task]));

    const personRef = (userId: number | null): PersonRef | null => {
      if (userId === null) return null;
      const person = people.get(userId);
      return person ? toPersonRef(person) : null;
    };

    return messages.map((message) => {
      const deleted = message.deletedAt !== null;
      const reply =
        message.replyToId === null
          ? undefined
          : repliesById.get(message.replyToId);
      const task =
        message.taskId === null ? undefined : tasksById.get(message.taskId);

      return {
        id: message.id,
        roomId: message.roomId,
        seq: message.seq,
        clientId: message.clientId,
        kind: message.kind,
        // Удалённое сообщение читатель не видит — ни текста, ни файлов.
        body: deleted ? '' : message.body,
        payload: message.payload,
        author: personRef(message.authorId),
        authorCabinetId: message.authorCabinetId,
        attachments: deleted
          ? []
          : (attachmentsByMessage.get(message.id) ?? []).map(toAttachmentView),
        replyTo:
          deleted || !reply
            ? null
            : this.replyPreview(
                reply,
                people,
                replyAttachments.get(reply.id)?.[0],
              ),
        forwardedFrom:
          message.forwardedFromId === null &&
          message.forwardOriginCabinetId === null
            ? null
            : forwardOrigin(
                personRef(message.forwardOriginAuthorId),
                message.forwardOriginCabinetId,
              ),
        task: deleted || !task ? null : this.taskCard(task, people),
        taskRemoved: message.kind === 'task' && !deleted && !task,
        editedAt: iso(message.editedAt),
        deletedAt: iso(message.deletedAt),
        createdAt: message.createdAt.toISOString(),
      };
    });
  }

  /** Вложения сообщений в порядке альбома, вместе с их файлами. */
  private async attachmentsOf(
    messageIds: number[],
  ): Promise<Map<number, ChatAttachment[]>> {
    const byMessage = new Map<number, ChatAttachment[]>();
    if (messageIds.length === 0) return byMessage;
    const links = await this.links.find({
      where: { messageId: In(messageIds) },
      relations: { attachment: { file: true } },
      order: { messageId: 'ASC', position: 'ASC' },
    });
    for (const link of links) {
      if (!link.attachment) {
        throw new Error(
          `Вложение ${link.attachmentId} сообщения #${link.messageId} не прочитано`,
        );
      }
      const list = byMessage.get(link.messageId) ?? [];
      list.push(link.attachment);
      byMessage.set(link.messageId, list);
    }
    return byMessage;
  }

  private replyPreview(
    reply: ChatMessage,
    people: Map<number, ChatPerson>,
    attachment: ChatAttachment | undefined,
  ): ReplyPreview {
    const deleted = reply.deletedAt !== null;
    const author =
      reply.authorId === null ? undefined : people.get(reply.authorId);
    return {
      id: reply.id,
      seq: reply.seq,
      kind: reply.kind,
      body: deleted
        ? ''
        : [...reply.body].slice(0, REPLY_PREVIEW_CHARS).join(''),
      authorId: author ? author.userId : null,
      authorName: author ? displayNameOf(author) : null,
      authorCabinetId: reply.authorCabinetId,
      deleted,
      attachmentKind: deleted ? null : (attachment?.kind ?? null),
    };
  }

  private taskCard(task: Task, people: Map<number, ChatPerson>): TaskCardView {
    const ref = (userId: number): PersonRef => {
      const person = people.get(userId);
      // Участник задачи — строка `user` с каскадом: пока задача жива, жив и он.
      if (!person) {
        throw new Error(`Участник #${userId} задачи #${task.id} не найден`);
      }
      return toPersonRef(person);
    };
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      deadline: iso(task.deadline),
      assignee: ref(task.assigneeId),
      assignedBy: ref(task.assignedById),
      createdBy: ref(task.createdById),
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    };
  }
}

function iso(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

function unique(values: (number | null)[]): number[] {
  return [
    ...new Set(values.filter((value): value is number => value !== null)),
  ];
}

/** «Переслано от»: первоисточник и его кабинет; логина может уже не быть. */
function forwardOrigin(
  author: PersonRef | null,
  cabinetId: number | null,
): NonNullable<MessageView['forwardedFrom']> {
  return {
    authorId: author?.userId ?? null,
    authorName: author?.name ?? null,
    cabinetId,
  };
}
