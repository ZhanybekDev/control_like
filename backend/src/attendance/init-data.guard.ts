import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AttendanceConfig } from './attendance.config';
import * as texts from './attendance.texts';
import {
  checkInitData,
  InitDataError,
  type TelegramWebAppUser,
} from './init-data.util';

export const INIT_DATA_HEADER = 'x-init-data';

export interface RequestWithTelegramUser extends Request {
  telegramUser?: TelegramWebAppUser;
}

/**
 * Пропускает запрос только с валидной подписью Telegram Mini App.
 *
 * Подпись читается из заголовка `X-Init-Data`, а не из поля формы, хотя ТЗ описывало
 * поле. Причина техническая: гварды в NestJS выполняются **до** разбора тела, поэтому
 * при multipart-загрузке кадра поле формы гварду ещё недоступно. Вариант «для одного
 * эндпойнта проверяем в контроллере» означал бы два разных пути авторизации и
 * возможность однажды забыть один из них. Требование ТЗ — кадр, координаты и подпись в
 * одном запросе — заголовком соблюдается полностью.
 */
@Injectable()
export class InitDataGuard implements CanActivate {
  private readonly logger = new Logger(InitDataGuard.name);

  constructor(private readonly config: AttendanceConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithTelegramUser>();
    const header = request.headers[INIT_DATA_HEADER];
    const initData = Array.isArray(header) ? header[0] : (header ?? '');

    try {
      request.telegramUser = checkInitData(initData, {
        botToken: this.config.botToken,
      });
    } catch (cause) {
      if (cause instanceof InitDataError) {
        // Причина остаётся в логе: клиенту она подсказала бы, что именно подбирать.
        this.logger.warn(`initData отклонён: ${cause.message}`);
        throw new UnauthorizedException(texts.SIGNATURE_REJECTED);
      }
      throw cause;
    }
    return true;
  }
}
