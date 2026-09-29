import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// Экраны, которые Mini App открывает по ссылке. У заданий и чатов пути те же,
// что на сайте, поэтому ссылка уведомления (`/tasks/12`, `/chats/7%D0%B0`)
// годится обоим без перевода; `/kpd/today` — КПД за сегодня, какой день
// «сегодня», решает сервер при открытии. Всё остальное Mini App не показывает —
// такие ссылки ведут на сайт. Зеркало `START_PATH` в
// frontend/src/pages/miniapp/model/paths.ts.
const MINIAPP_PATH =
  /^\/(?:kpd(?:\/(?:today|\d{4}-\d{2}-\d{2}))?|tasks(?:\/\d+)?|chats(?:\/[^/?#]+)?)?$/;

/** Параметр адреса, которым Mini App узнаёт, какой экран открыть первым. */
export const MINIAPP_TARGET_PARAM = 'to';

/**
 * Адрес Mini App и ссылки внутрь него.
 *
 * Приложение одно: кнопка меню бота, `/day`, `/chat` и «Открыть» под
 * уведомлениями ведут в него же, отличается только первый экран.
 */
@Injectable()
export class MiniAppConfig {
  /** Публичный HTTPS-адрес (`https://<домен>/app`); null — Mini App не настроен. */
  readonly url: string | null;

  constructor(config: ConfigService) {
    const raw = config.get<string>('MINIAPP_URL');
    this.url = raw === undefined || raw === '' ? null : raw;
  }

  /**
   * Адрес, открывающий Mini App сразу на экране `path`. null — Mini App не
   * настроен или такого экрана в нём нет: тогда вызывающий ведёт на сайт.
   */
  link(path: string): string | null {
    if (this.url === null || !MINIAPP_PATH.test(path)) return null;
    if (path === '/') return this.url;
    const url = new URL(this.url);
    url.searchParams.set(MINIAPP_TARGET_PARAM, path);
    return url.toString();
  }
}
