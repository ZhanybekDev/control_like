import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { CHAT_TOKEN_SCOPE, type JwtPayload } from '../auth/auth.types';
import type { Language } from '../common/language.constants';
import { checkInitData, InitDataError } from '../kpd/init-data.util';
import { ChatDirectoryService } from './chat-directory.service';

/**
 * Сессия Mini App живёт полдня: за это время чат открывают заново не раз, а
 * каждое открытие подписывает Telegram и выдаёт свежую.
 */
export const CHAT_APP_SESSION_SECONDS = 12 * 60 * 60;

export interface ChatAppSession {
  /** Язык карточки — на нём Mini App и заговорит. */
  language: Language;
}

/**
 * Вход в чат из Telegram. Личность подтверждает подпись `initData` — тот же
 * механизм, что у Mini App КПД. Взамен выдаётся токен «только чат»: им не
 * открыть ничего, кроме маршрутов с @ChatScope() (TokenScopeGuard).
 */
@Injectable()
export class ChatAppService {
  private readonly logger = new Logger(ChatAppService.name);

  constructor(
    private readonly directory: ChatDirectoryService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async open(
    initData: string,
  ): Promise<{ token: string; session: ChatAppSession }> {
    let telegramUserId: number;
    try {
      telegramUserId = checkInitData(initData, {
        botToken: this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '',
      }).id;
    } catch (error) {
      if (!(error instanceof InitDataError)) throw error;
      // Причина — в лог: клиенту она подсказала бы, что подбирать.
      this.logger.warn(`initData Mini App чата отклонён: ${error.message}`);
      throw new UnauthorizedException(
        'Telegram не подтвердил вход — закройте чат и откройте его заново',
      );
    }

    const person = await this.directory.personByTelegram(telegramUserId);
    if (!person) {
      throw new ForbiddenException(
        'Этот Telegram не привязан к сотруднику — откройте бота и нажмите /start',
      );
    }
    if (person.cabinetId === null) {
      throw new ForbiddenException(
        'Вам не назначен кабинет — попросите администратора посадить вас в кабинет',
      );
    }

    const payload: JwtPayload = {
      sub: person.userId,
      username: person.username,
      scope: CHAT_TOKEN_SCOPE,
    };
    return {
      token: this.jwt.sign(payload, { expiresIn: CHAT_APP_SESSION_SECONDS }),
      session: { language: person.language },
    };
  }
}
