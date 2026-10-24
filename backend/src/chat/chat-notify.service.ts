import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { chatLink } from '../cabinets/chat-link';
import { chatTexts, type ChatTexts } from '../common/i18n/chat-texts';
import { NotificationsService } from '../notifications/notifications.service';
import { peerOf } from './chat-access.service';
import { ChatDirectoryService } from './chat-directory.service';
import type { MessageView } from './dto/chat.views';
import type { ChatRoom } from './entities/chat-room.entity';

// Превью в уведомлении — одна строка на экране блокировки, не больше.
const PREVIEW_CHARS = 120;

/** Короткое описание сообщения на языке получателя. */
export function previewOf(message: MessageView, texts: ChatTexts): string {
  const caption = message.body.trim();
  const clip = (text: string) =>
    text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;

  switch (message.kind) {
    case 'task':
      return texts.previewTask(message.task?.title ?? caption);
    case 'file': {
      const first = message.attachments[0];
      return clip(caption || texts.previewFile(first?.name ?? ''));
    }
    case 'media': {
      if (caption) return clip(caption);
      if (message.attachments.length > 1) {
        return texts.previewAlbum(message.attachments.length);
      }
      return message.attachments[0]?.kind === 'video'
        ? texts.PREVIEW_VIDEO
        : texts.PREVIEW_PHOTO;
    }
    default:
      return clip(caption);
  }
}

/**
 * Кому и что сказать о новом сообщении треда.
 *
 * Получатели — все, кто сидит в обоих кабинетах, кроме автора: тред общий, и
 * сообщение коллеги из своего кабинета — такая же новость, как и чужое.
 * Исполнителю задачи строка о карточке не дублируется — о задаче ему скажет
 * своё уведомление.
 */
@Injectable()
export class ChatNotifyService {
  private readonly logger = new Logger(ChatNotifyService.name);

  constructor(
    private readonly directory: ChatDirectoryService,
    private readonly notifications: NotificationsService,
    @InjectRepository(Cabinet)
    private readonly cabinets: Repository<Cabinet>,
  ) {}

  /**
   * Не бросает: сообщение уже записано и разослано, и сбой уведомления не
   * должен превращать успешную отправку в ошибку у автора. Сбой — в лог.
   */
  async messagePosted(room: ChatRoom, message: MessageView): Promise<void> {
    if (message.kind === 'system') return;
    try {
      await this.notifyThread(room, message);
    } catch (error) {
      this.logger.error(
        `Уведомления о сообщении #${message.id} не разосланы`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async notifyThread(
    room: ChatRoom,
    message: MessageView,
  ): Promise<void> {
    const pair = [room.cabinetLowId, room.cabinetHighId];
    const [recipients, cabinets] = await Promise.all([
      this.directory.seatedIn(pair),
      this.cabinets.find({
        where: {
          id: In([
            ...new Set([
              ...pair,
              ...(message.authorCabinetId === null
                ? []
                : [message.authorCabinetId]),
            ]),
          ]),
        },
      }),
    ]);
    const byId = new Map(cabinets.map((cabinet) => [cabinet.id, cabinet]));
    const authorCabinet =
      message.authorCabinetId === null
        ? undefined
        : byId.get(message.authorCabinetId);

    for (const person of recipients) {
      if (person.userId === message.author?.userId) continue;
      if (message.task?.assignee.userId === person.userId) continue;
      if (person.cabinetId === null) continue;

      const texts = chatTexts(person.language);
      const peerId = peerOf(room, person.cabinetId);
      const peer = byId.get(peerId);
      if (!peer) continue;

      await this.notifications.push({
        userId: person.userId,
        kind: 'chat_message',
        groupKey: `chat:${room.id}`,
        title: texts.threadTitle(peer.number, peer.name),
        body: texts.messageLine(
          message.author?.name ?? '—',
          authorCabinet?.number ?? null,
          previewOf(message, texts),
        ),
        link: chatLink(peer.number),
        roomId: room.id,
      });
    }
  }
}
