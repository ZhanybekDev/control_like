import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { StorageService } from '../storage/storage.service';
import { ChatUploadService } from './chat-upload.service';
import type { AttachmentView } from './dto/chat.views';
import { StartUploadDto, type UploadTicket } from './dto/upload.inputs';

const VARIANTS = ['original', 'thumb', 'poster'] as const;
type Variant = (typeof VARIANTS)[number];

const RANGE_FORMAT = /^bytes=\d*-\d*$/;

// Файлы не меняются (обработка пишет производные под новыми ключами до того,
// как вложение станет «готово»), но доступ к ним может пропасть — поэтому
// кэш только личный и на сутки, а не навсегда.
const CACHE_CONTROL = 'private, max-age=86400';

// Пользовательский файл отдаётся с нашего origin, значит, всё, что браузер
// сумеет исполнить, исполнится от имени сотрудника. Песочница и запрет
// угадывать тип — вторая линия защиты после отказа показывать SVG картинкой.
const FILE_CSP =
  "default-src 'none'; img-src 'self'; media-src 'self'; sandbox";

function contentDisposition(
  kind: 'inline' | 'attachment',
  name: string,
): string {
  // Кириллица в имени — только через filename*: иначе заголовок невалиден.
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

// См. ChatController: лимит частоты снят, файл — это два десятка частей, а
// тред — десятки превью.
@SkipThrottle()
@Controller('chat')
export class ChatUploadController {
  private readonly logger = new Logger(ChatUploadController.name);

  constructor(
    private readonly uploads: ChatUploadService,
    private readonly storage: StorageService,
  ) {}

  @Post('uploads')
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: StartUploadDto,
  ): Promise<UploadTicket> {
    return this.uploads.start(user.id, dto);
  }

  /** Тело — сырые байты части (`application/octet-stream`), см. ChatModule. */
  @Put('uploads/:id/parts/:n')
  @HttpCode(HttpStatus.NO_CONTENT)
  async part(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('n', ParseIntPipe) n: number,
    @Req() request: Request,
  ): Promise<void> {
    if (!Buffer.isBuffer(request.body)) {
      throw new BadRequestException(
        'Часть файла отправляется как application/octet-stream',
      );
    }
    await this.uploads.putPart(user.id, id, n, request.body);
  }

  @Post('uploads/:id/complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AttachmentView> {
    return this.uploads.complete(user.id, id);
  }

  @Delete('uploads/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.uploads.cancel(user.id, id);
  }

  /**
   * Файл, превью или постер — потоком из хранилища, с поддержкой Range:
   * видео браузер тянет кусками, перематывая.
   */
  @Get('attachments/:id/:variant')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variant') variant: string,
    @Query('download') download: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!VARIANTS.includes(variant as Variant)) {
      throw new NotFoundException('Нет такого вида файла');
    }
    const attachment = await this.uploads.readable(user.id, id);
    const key =
      variant === 'original'
        ? attachment.objectKey
        : variant === 'thumb'
          ? attachment.thumbKey
          : attachment.posterKey;
    if (key === null) throw new NotFoundException('У файла нет такого вида');
    if (variant === 'original' && attachment.status !== 'ready') {
      throw new NotFoundException(
        attachment.status === 'failed'
          ? 'Файл не удалось обработать'
          : 'Файл ещё обрабатывается',
      );
    }

    const rangeHeader = request.headers.range;
    const range =
      typeof rangeHeader === 'string' && RANGE_FORMAT.test(rangeHeader)
        ? rangeHeader
        : null;
    const object = await this.storage.get(key, range);

    const type =
      variant === 'thumb'
        ? 'image/webp'
        : variant === 'poster'
          ? 'image/jpeg'
          : attachment.mime;
    const inline =
      variant !== 'original' ||
      (attachment.kind !== 'file' && download === undefined);

    response.status(
      object.contentRange ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK,
    );
    response.setHeader('Content-Type', type);
    response.setHeader('Content-Length', String(object.contentLength));
    response.setHeader('Accept-Ranges', 'bytes');
    if (object.contentRange)
      response.setHeader('Content-Range', object.contentRange);
    if (object.etag) response.setHeader('ETag', object.etag);
    response.setHeader('Cache-Control', CACHE_CONTROL);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', FILE_CSP);
    response.setHeader(
      'Content-Disposition',
      contentDisposition(
        inline ? 'inline' : 'attachment',
        attachment.originalName,
      ),
    );
    try {
      await pipeline(object.body, response);
    } catch (error) {
      // Читатель закрыл соединение — перемотал видео или ушёл со страницы.
      // Это штатный конец отдачи, а не сбой.
      if (
        (error as NodeJS.ErrnoException).code === 'ERR_STREAM_PREMATURE_CLOSE'
      ) {
        return;
      }
      // Заголовки уже ушли: ответить ошибкой нельзя, только оборвать поток.
      this.logger.error(
        `Отдача вложения ${id} (${variant}) оборвалась`,
        error instanceof Error ? error.stack : String(error),
      );
      response.destroy();
    }
  }
}
