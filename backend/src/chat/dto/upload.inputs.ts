import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { TrimmedString } from '../../common/validation';
import type { AttachmentView } from './chat.views';

/**
 * Как человек отправляет файл: «фото или видео» (покажется в треде картинкой)
 * или «файл» (скачивается как есть).
 */
export const UPLOAD_AS = ['media', 'file'] as const;
export type UploadAs = (typeof UPLOAD_AS)[number];

const MAX_NAME = 255;
const MAX_MIME = 200;

export class StartUploadDto {
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  sourceSha256?: string;

  /** Повтор запроса с тем же id не создаёт второй черновик. */
  @IsOptional()
  @IsUUID('4')
  uploadId?: string;

  @IsIn(UPLOAD_AS)
  as: UploadAs;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME)
  name: string;

  @IsInt()
  @Min(1)
  size: number;

  // Пустой тип бывает у файлов без расширения — такой файл уходит как
  // application/octet-stream, это решает клиент, а не сервер.
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_MIME)
  mime: string;
}

export interface UploadTicket {
  id: string;
  partSize: number;
  partCount: number;
}

export type StartUploadResult =
  | (UploadTicket & { status?: 'need_upload' })
  | { status: 'attached'; attachment: AttachmentView };
