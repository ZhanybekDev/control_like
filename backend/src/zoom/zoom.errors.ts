import { BadRequestException } from '@nestjs/common';

/** Zoom ответил ошибкой: HTTP-статус, код Zoom и его текст. */
export class ZoomApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: number | string | null,
    message: string,
  ) {
    super(message);
    this.name = 'ZoomApiError';
  }
}

/** Ключи Zoom не вставлены — Zoom-уведомление создать нельзя. */
export class ZoomNotConfiguredException extends BadRequestException {
  constructor() {
    super(
      'Zoom не подключён: вставьте ключи в «Уведомления → Подключение Zoom»',
    );
  }
}
