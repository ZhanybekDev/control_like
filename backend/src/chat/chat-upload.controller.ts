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
import { MiniAppScope } from '../auth/decorators/miniapp-scope.decorator';
import type { Request, Response } from 'express';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createBrotliDecompress } from 'node:zlib';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { StorageService, type StoredObject } from '../storage/storage.service';
import { ChatUploadService } from './chat-upload.service';
import type { AttachmentView } from './dto/chat.views';
import { StartUploadDto, type StartUploadResult } from './dto/upload.inputs';
import type { ChatFile, StoredEncoding } from './entities/chat-file.entity';
import type { ChatAttachment } from './entities/chat-attachment.entity';

const VARIANTS = ['original', 'thumb', 'poster'] as const;
type Variant = (typeof VARIANTS)[number];

const RANGE_FORMAT = /^bytes=\d*-\d*$/;

// Файлы не меняются (готовый файл пишется один раз и только потом становится
// доступен), но доступ к ним может пропасть — поэтому кэш только личный и на
// сутки, а не навсегда.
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

/** Принимает ли браузер это сжатие. Нет заголовка — не принимает ничего. */
function acceptsEncoding(request: Request, encoding: string): boolean {
  return (
    typeof request.headers['accept-encoding'] === 'string' &&
    request.acceptsEncodings(encoding) === encoding
  );
}

// См. ChatController: лимит частоты снят, файл — это два десятка частей, а
// тред — десятки превью.
@MiniAppScope()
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
  ): Promise<StartUploadResult> {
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
   * Файл, превью или постер — потоком из хранилища. Видео и фото — с Range:
   * видео браузер тянет кусками, перематывая. Сжатый документ уходит сжатым,
   * и разжимает его браузер; браузеру, который Brotli не принимает, сервер
   * разжимает сам.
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
    await this.sendAttachment(
      attachment,
      variant,
      download,
      request,
      response,
      CACHE_CONTROL,
    );
  }

  @Get('observed-rooms/:roomId/attachments/:id/:variant')
  async downloadObserved(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId', ParseIntPipe) roomId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variant') variant: string,
    @Query('download') download: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    response.setHeader('Cache-Control', 'private, no-store');
    if (!VARIANTS.includes(variant as Variant))
      throw new NotFoundException('Нет такого вида файла');
    const attachment = await this.uploads.readableObserved(user.id, roomId, id);
    await this.sendAttachment(
      attachment,
      variant,
      download,
      request,
      response,
      'private, no-store',
    );
  }

  private async sendAttachment(
    attachment: ChatAttachment,
    variant: string,
    download: string | undefined,
    request: Request,
    response: Response,
    cacheControl: string,
  ): Promise<void> {
    const id = attachment.id;
    const file = attachment.file;
    if (attachment.status !== 'ready' || !file) {
      throw new NotFoundException(
        attachment.status === 'failed'
          ? 'Файл не удалось обработать'
          : 'Файл ещё обрабатывается',
      );
    }
    const key =
      variant === 'original'
        ? file.objectKey
        : variant === 'thumb'
          ? file.thumbKey
          : file.posterKey;
    if (key === null) throw new NotFoundException('У файла нет такого вида');

    const inline =
      variant !== 'original' ||
      (attachment.kind !== 'file' && download === undefined);
    response.setHeader('Cache-Control', cacheControl);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', FILE_CSP);
    response.setHeader(
      'Content-Disposition',
      contentDisposition(
        inline ? 'inline' : 'attachment',
        attachment.originalName,
      ),
    );

    if (variant === 'original' && file.encoding !== null) {
      await this.sendEncoded(request, response, file, file.encoding, key, id);
      return;
    }

    const rangeHeader = request.headers.range;
    const range =
      typeof rangeHeader === 'string' && RANGE_FORMAT.test(rangeHeader)
        ? rangeHeader
        : null;
    const object = await this.storage.get(key, range);
    response.status(
      object.contentRange ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK,
    );
    response.setHeader(
      'Content-Type',
      variant === 'thumb'
        ? 'image/webp'
        : variant === 'poster'
          ? 'image/jpeg'
          : file.mime,
    );
    response.setHeader('Content-Length', String(object.contentLength));
    response.setHeader('Accept-Ranges', 'bytes');
    if (object.contentRange) {
      response.setHeader('Content-Range', object.contentRange);
    }
    if (object.etag) response.setHeader('ETag', object.etag);
    await this.stream(object.body, response, id, variant);
  }

  /**
   * Сжатый документ. Диапазонов нет: кусок сжатого потока без начала не
   * разжать, а документ и так скачивается целиком.
   */
  private async sendEncoded(
    request: Request,
    response: Response,
    file: ChatFile,
    encoding: StoredEncoding,
    key: string,
    id: string,
  ): Promise<void> {
    const object: StoredObject = await this.storage.get(key, null);
    response.status(HttpStatus.OK);
    response.setHeader('Content-Type', file.mime);
    response.setHeader('Accept-Ranges', 'none');
    response.setHeader('Vary', 'Accept-Encoding');
    if (acceptsEncoding(request, encoding)) {
      response.setHeader('Content-Encoding', encoding);
      response.setHeader('Content-Length', String(object.contentLength));
      if (object.etag) response.setHeader('ETag', object.etag);
      await this.stream(object.body, response, id, 'original');
      return;
    }
    response.setHeader('Content-Length', String(file.size));
    await this.stream(object.body, response, id, 'original', {
      decompress: true,
    });
  }

  private async stream(
    body: Readable,
    response: Response,
    id: string,
    variant: string,
    options: { decompress?: boolean } = {},
  ): Promise<void> {
    try {
      if (options.decompress) {
        await pipeline(body, createBrotliDecompress(), response);
      } else {
        await pipeline(body, response);
      }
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
