import { HttpStatus, Logger } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import type { NextFunction, Request, Response } from 'express';

/**
 * Защита от подделки запросов с чужого сайта (CSRF) и от чужого подключения к
 * сокету (CSWSH).
 *
 * Сессия Mini App — межсайтовая кука (`SameSite=None`): иначе Telegram Web,
 * открывающий приложение во фрейме, её не пришлёт. Такую куку браузер
 * приложит и к запросу, который отправила чужая страница, поэтому решать «наш
 * ли это запрос» по куке нельзя — решают заголовки, которые страница подделать
 * не может.
 *
 * Алгоритм — как у `http.CrossOriginProtection` в Go 1.25:
 * 1. `Sec-Fetch-Site` есть (все современные браузеры) — свой запрос только
 *    `same-origin` или `none` (адрес набран руками, закладка).
 * 2. Нет ни его, ни `Origin` — это не браузер (curl, тесты, сервер): куки
 *    чужого сайта у него нет, пропускаем.
 * 3. Старый браузер: `Origin` должен совпасть с `Host` запроса.
 *
 * Со своим адресом сверяется `Host`, а не `FRONTEND_ORIGIN`: сайт открывают и
 * по домену через туннель, и по адресу в локальной сети, и оба — свои.
 */
export function isCrossOriginRequest({
  secFetchSite,
  origin,
  host,
}: {
  secFetchSite?: string;
  origin?: string;
  host?: string;
}): boolean {
  if (secFetchSite !== undefined) {
    return secFetchSite !== 'same-origin' && secFetchSite !== 'none';
  }
  if (origin === undefined) return false;
  if (host === undefined) return true;
  try {
    return new URL(origin).host !== host;
  } catch {
    // `Origin: null` (песочница, file://) и прочий мусор — не наш сайт.
    return true;
  }
}

/** Проверка по заголовкам запроса — для HTTP и для рукопожатия сокета. */
export function isCrossOriginHeaders(headers: IncomingHttpHeaders): boolean {
  return isCrossOriginRequest({
    secFetchSite: single(headers['sec-fetch-site']),
    origin: single(headers.origin),
    host: single(headers.host),
  });
}

// Читающие запросы чужая страница отправить может, но ответа не увидит (CORS),
// а изменить ими ничего нельзя — проверять незачем.
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

const logger = new Logger('CrossOriginProtection');

/** Express-middleware: изменяющий запрос с чужого сайта получает 403. */
export function crossOriginProtection(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (
    SAFE_METHODS.has(request.method) ||
    !isCrossOriginHeaders(request.headers)
  ) {
    next();
    return;
  }
  logger.warn(
    `Отклонён запрос с чужого сайта: ${request.method} ${request.originalUrl}` +
      ` (Origin: ${single(request.headers.origin) ?? '—'},` +
      ` Sec-Fetch-Site: ${single(request.headers['sec-fetch-site']) ?? '—'})`,
  );
  response.status(HttpStatus.FORBIDDEN).json({
    statusCode: HttpStatus.FORBIDDEN,
    message: 'Запрос отправлен с чужого сайта',
  });
}

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
