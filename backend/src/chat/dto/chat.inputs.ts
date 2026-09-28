import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TrimmedString, WhenPresent } from '../../common/validation';

export const MAX_MESSAGE_CHARS = 4000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;
// Пересылка в каждый кабинет разом — это десятки тредов одним кликом; больше,
// чем кабинетов в организации, не бывает.
const MAX_FORWARD_TARGETS = 50;
const MAX_HISTORY_PAGE = 100;
export const DEFAULT_HISTORY_PAGE = 50;
const MAX_SEARCH_CHARS = 100;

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
  @IsArray()
  @ArrayMaxSize(MAX_ATTACHMENTS_PER_MESSAGE)
  @IsUUID(undefined, { each: true })
  attachmentIds?: string[];

  @WhenPresent()
  @IsInt()
  @Min(1)
  replyToId?: number;
}

export class EditMessageDto {
  @IsString()
  @MaxLength(MAX_MESSAGE_CHARS)
  body: string;
}

export class ForwardMessageDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_FORWARD_TARGETS)
  @IsInt({ each: true })
  peerCabinetIds: number[];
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
