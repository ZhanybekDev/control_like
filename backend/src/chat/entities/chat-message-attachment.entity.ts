import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ChatAttachment } from './chat-attachment.entity';

/**
 * Вложение в сообщении. Одна загрузка может стоять в нескольких сообщениях:
 * пересылка ссылается на те же загрузки, а не копирует их.
 */
@Entity('chat_message_attachment')
export class ChatMessageAttachment {
  @PrimaryColumn({ type: 'int' })
  messageId: number;

  @PrimaryColumn({ type: 'uuid' })
  attachmentId: string;

  /** Порядок в альбоме сообщения. */
  @Column({ type: 'smallint' })
  position: number;

  /** Загружается только по `relations: { attachment: true }`. */
  @ManyToOne(() => ChatAttachment)
  @JoinColumn({
    name: 'attachmentId',
    foreignKeyConstraintName: 'FK_chat_message_attachment_attachment',
  })
  attachment?: ChatAttachment;
}
