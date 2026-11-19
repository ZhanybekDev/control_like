import { HttpStatus, type Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createBrotliDecompress } from 'node:zlib';
import type { StorageService } from './storage.service';

/**
 * Отдача объекта из хранилища потоком — общая для чата и видеоотчётов.
 *
 * Здесь только то, что одинаково у всех: Range, заголовки содержимого и
 * безопасности, поток с разбором обрыва. Имя файла (`Content-Disposition`) и
 * сжатые документы — забота вызывающего.
 */

const RANGE_FORMAT = /^bytes=\d*-\d*$/;

// Пользовательский файл отдаётся с нашего origin, значит, всё, что браузер
// сумеет исполнить, исполнится от имени сотрудника. Песочница и запрет
// угадывать тип — вторая линия защиты после отказа показывать SVG картинкой.
export const FILE_CSP =
  "default-src 'none'; img-src 'self'; media-src 'self'; sandbox";

/** Кто отдаёт и что — для строки в логе, если поток оборвётся. */
export interface StreamLog {
  logger: Logger;
  label: string;
}

/** Кэш и заголовки безопасности пользовательского файла. */
export function setStoredObjectHeaders(
  response: Response,
  cacheControl: string,
): void {
  response.setHeader('Cache-Control', cacheControl);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', FILE_CSP);
}

/**
 * Объект целиком или диапазоном из заголовка `Range` — видео браузер тянет
 * кусками, перематывая. Неразборчивый `Range` игнорируется, а не отвергается:
 * так делает и любой статический сервер.
 */
export async function sendStoredObject(
  storage: StorageService,
  key: string,
  contentType: string,
  request: Request,
  response: Response,
  cacheControl: string,
  log: StreamLog,
): Promise<void> {
  setStoredObjectHeaders(response, cacheControl);
  const rangeHeader = request.headers.range;
  const range =
    typeof rangeHeader === 'string' && RANGE_FORMAT.test(rangeHeader)
      ? rangeHeader
      : null;
  const object = await storage.get(key, range);
  response.status(
    object.contentRange ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK,
  );
  response.setHeader('Content-Type', contentType);
  response.setHeader('Content-Length', String(object.contentLength));
  response.setHeader('Accept-Ranges', 'bytes');
  if (object.contentRange) {
    response.setHeader('Content-Range', object.contentRange);
  }
  if (object.etag) response.setHeader('ETag', object.etag);
  await pipeStoredBody(object.body, response, log);
}

/**
 * Перекачка тела объекта в ответ. Обрыв со стороны читателя — штатный конец,
 * остальное — в лог и обрыв ответа: заголовки уже ушли, и ответить ошибкой
 * нельзя.
 */
export async function pipeStoredBody(
  body: Readable,
  response: Response,
  log: StreamLog,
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
    log.logger.error(
      `Отдача ${log.label} оборвалась`,
      error instanceof Error ? error.stack : String(error),
    );
    response.destroy();
  }
}
