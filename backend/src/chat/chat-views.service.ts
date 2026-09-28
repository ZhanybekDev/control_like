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
import { ChatAttachment } from './entities/chat-attachment.entity';
import { ChatMessage } from './entities/chat-message.entity';

// Цитата в ответе — начало сообщения, а не всё оно: полный текст есть по
// клику, а длинная простыня в пузыре ответа съедала бы экран.
const REPLY_PREVIEW_CHARS = 140;

export function toAttachmentView(attachment: ChatAttachment): AttachmentView {
  return {
    id: attachment.id,
    kind: attachment.kind,
    status: attachment.status,
    mime: attachment.mime,
    size: attachment.size,
    name: attachment.originalName,
    width: attachment.width,
    height: attachment.height,
    durationMs: attachment.durationMs,
    hasThumb: attachment.thumbKey !== null,
    hasPoster: attachment.posterKey !== null,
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
    @InjectRepository(ChatAttachment)
    private readonly attachments: Repository<ChatAttachment>,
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

    const [attachments, replies, tasks] = await Promise.all([
      this.attachments.find({
        where: { messageId: In(ids) },
        order: { position: 'ASC' },
      }),
      replyIds.length
        ? this.messages.find({ where: { id: In(replyIds) } })
        : Promise.resolve([]),
      taskIds.length
        ? this.tasks.find({ where: { id: In(taskIds) } })
        : Promise.resolve([]),
    ]);
    const replyAttachments = replyIds.length
      ? await this.attachments.find({
          where: { messageId: In(replyIds) },
          order: { position: 'ASC' },
        })
      : [];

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

    const attachmentsByMessage = groupBy(attachments, (a) => a.messageId);
    const firstReplyAttachment = new Map<number, ChatAttachment>();
    for (const attachment of replyAttachments) {
      if (
        attachment.messageId !== null &&
        !firstReplyAttachment.has(attachment.messageId)
      ) {
        firstReplyAttachment.set(attachment.messageId, attachment);
      }
    }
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
                firstReplyAttachment.get(reply.id),
              ),
        forwardedFrom:
          message.forwardedFromId === null &&
          message.forwardOriginCabinetId === null
            ? null
            : {
                authorName:
                  personRef(message.forwardOriginAuthorId)?.name ?? null,
                cabinetId: message.forwardOriginCabinetId,
              },
        task: deleted || !task ? null : this.taskCard(task, people),
        taskRemoved: message.kind === 'task' && !deleted && !task,
        editedAt: iso(message.editedAt),
        deletedAt: iso(message.deletedAt),
        createdAt: message.createdAt.toISOString(),
      };
    });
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

function groupBy<T>(
  items: T[],
  key: (item: T) => number | null,
): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const id = key(item);
    if (id === null) continue;
    const list = groups.get(id) ?? [];
    list.push(item);
    groups.set(id, list);
  }
  return groups;
}
