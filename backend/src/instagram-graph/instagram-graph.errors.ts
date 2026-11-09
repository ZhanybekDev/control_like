import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';

// Коды в теле ответа: по ним фронтенд и вызывающий код отличают отказ
// официального API от прочих 502/503. 401 наружу не отдаём ни в каком случае:
// фронтенд считает 401 без `code` истёкшей сессией приложения и разлогинивает.
export const INSTAGRAM_GRAPH_NOT_CONFIGURED = 'INSTAGRAM_GRAPH_NOT_CONFIGURED';
export const INSTAGRAM_GRAPH_TOKEN_INVALID = 'INSTAGRAM_GRAPH_TOKEN_INVALID';
export const INSTAGRAM_GRAPH_RATE_LIMIT = 'INSTAGRAM_GRAPH_RATE_LIMIT';
export const INSTAGRAM_GRAPH_REQUEST_FAILED = 'INSTAGRAM_GRAPH_REQUEST_FAILED';

// Токен ещё не вставлен администратором.
export class InstagramGraphNotConfiguredException extends ServiceUnavailableException {
  constructor() {
    super({
      message:
        'Официальный API Instagram не подключён — администратор должен вставить токен в настройках подключения Instagram (вкладка «Официальный API»).',
      code: INSTAGRAM_GRAPH_NOT_CONFIGURED,
    });
  }
}

// Graph `code 190`: токен отозван, истёк или выдан не тому приложению.
export class InstagramGraphTokenInvalidException extends ServiceUnavailableException {
  constructor(readonly graphMessage: string) {
    super({
      message: `Токен Instagram API недействителен: ${graphMessage}. Сгенерируйте новый токен и вставьте его в настройках подключения.`,
      code: INSTAGRAM_GRAPH_TOKEN_INVALID,
    });
  }
}

// Graph `code 4/17/32/613`: превышен лимит запросов приложения или аккаунта.
export class InstagramGraphRateLimitException extends ServiceUnavailableException {
  constructor(graphMessage: string) {
    super({
      message: `Instagram API ограничил число запросов: ${graphMessage}. Повторите позже.`,
      code: INSTAGRAM_GRAPH_RATE_LIMIT,
    });
  }
}

// Любой другой отказ: ошибка Graph, сеть, таймаут, нечитаемый ответ.
export class InstagramGraphRequestError extends BadGatewayException {
  constructor(message: string) {
    super({
      message: `Instagram API: ${message}`,
      code: INSTAGRAM_GRAPH_REQUEST_FAILED,
    });
  }
}
