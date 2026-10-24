import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TrimmedString, WhenPresent } from '../../common/validation';
import {
  MAX_TASK_DESCRIPTION,
  MAX_TASK_TITLE,
} from '../../tasks/dto/create-task.dto';

export const MAX_MESSAGE_CHARS = 4000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;
// Пересылка в каждый кабинет разом — это десятки тредов одним кликом; больше,
// чем кабинетов в организации, не бывает.
export const MAX_FORWARD_TARGETS = 50;
// Выбор в треде — то, что видно на паре экранов; сотня с запасом.
const MAX_FORWARD_MESSAGES = 100;
const MAX_HISTORY_PAGE = 100;
export const DEFAULT_HISTORY_PAGE = 50;
const MAX_SEARCH_CHARS = 100;

/**
 * Список загрузок сообщения: id загрузок, не больше, чем влезает в одно
 * сообщение. `min` — сколько обязательно (часть альбома не бывает пустой).
 */
function AttachmentIdList({ min = 0 }: { min?: number } = {}) {
  return applyDecorators(
    IsArray(),
    ArrayMinSize(min),
    ArrayMaxSize(MAX_ATTACHMENTS_PER_MESSAGE),
    IsUUID(undefined, { each: true }),
  );
}

export class SendMessageDto {
  // Повтор отправки (обрыв связи до ответа) с тем же clientId вернёт уже
  // записанное сообщение, а не второе такое же.
  @IsUUID()
  clientId: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX_MESSAGE_CHARS)
  body?: string;

  @WhenPresent()
  @AttachmentIdList()
  attachmentIds?: string[];

  @WhenPresent()
  @IsInt()
  @Min(1)
  replyToId?: number;
}

/**
 * Задача в тред: создаётся вместе со своей карточкой. Поля задачи — те же и с
 * теми же пределами, что у `CreateTaskDto`; исполнитель обязан сидеть в
 * кабинете-получателе (проверяет сервис — это правило данных, а не формы).
 */
export class SendTaskDto {
  @IsUUID()
  clientId: string;

  @IsInt()
  @Min(1)
  assigneeId: number;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TASK_TITLE)
  title: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX_TASK_DESCRIPTION)
  description?: string;

  @WhenPresent()
  @IsISO8601()
  deadline?: string;

  @WhenPresent()
  @AttachmentIdList()
  attachmentIds?: string[];
}

/** Карточка уже существующей задачи — в тред с кабинетом её участника. */
export class SendTaskCardDto {
  @IsUUID()
  clientId: string;

  @IsInt()
  @Min(1)
  taskId: number;
}

export class EditMessageDto {
  @IsString()
  @MaxLength(MAX_MESSAGE_CHARS)
  body: string;
}

/** Из сообщения — только эти вложения: фото из альбома, файл из пачки. */
export class ForwardPartDto {
  @IsInt()
  @Min(1)
  messageId: number;

  @AttachmentIdList({ min: 1 })
  attachmentIds: string[];
}

export class ForwardMessagesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_FORWARD_MESSAGES)
  @IsInt({ each: true })
  @Min(1, { each: true })
  messageIds: number[];

  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(MAX_FORWARD_TARGETS)
  @IsInt({ each: true })
  peerCabinetIds: number[];

  @WhenPresent()
  @IsArray()
  @ArrayMaxSize(MAX_FORWARD_TARGETS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  observedRoomIds?: number[];

  /**
   * Из каких сообщений переслать не всё, а часть вложений. Остальные из
   * `messageIds` пересылаются целиком — так в одной пачке уходят и целые
   * сообщения, и одно фото из альбома.
   */
  @WhenPresent()
  @IsArray()
  @ArrayMaxSize(MAX_FORWARD_MESSAGES)
  @ValidateNested({ each: true })
  @Type(() => ForwardPartDto)
  parts?: ForwardPartDto[];

  /** Своё слово к пересылке — отдельным сообщением сразу под пересланным. */
  @WhenPresent()
  @TrimmedString()
  @IsString()
  @MaxLength(MAX_MESSAGE_CHARS)
  comment?: string;
}

export class MarkReadDto {
  @IsInt()
  @Min(0)
  seq: number;
}

export class HistoryQuery {
  @WhenPresent()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beforeSeq?: number;

  @WhenPresent()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  afterSeq?: number;

  @WhenPresent()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_HISTORY_PAGE)
  limit?: number;
}

export class SearchQuery {
  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SEARCH_CHARS)
  q: string;
}

export const MEDIA_SECTIONS = ['media', 'files'] as const;
export type MediaSection = (typeof MEDIA_SECTIONS)[number];

export class MediaQuery {
  @IsIn(MEDIA_SECTIONS)
  section: MediaSection;

  @WhenPresent()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beforeSeq?: number;
}

export class RoomTasksQuery {
  @WhenPresent()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beforeSeq?: number;
}
