import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccountsService } from '../accounts/accounts.service';
import { toLanguage, type Language } from '../common/language.constants';
import { loginUsernameOf } from '../common/login-username';
import { UsersService } from '../users/users.service';
import { MINIAPP_TOKEN_SCOPE, type JwtPayload } from './auth.types';
import { checkInitData, InitDataError } from './init-data.util';

/**
 * Сессия Mini App живёт полдня: за это время приложение открывают заново не
 * раз, а каждое открытие подписывает Telegram и выдаёт свежую.
 */
export const MINIAPP_SESSION_SECONDS = 12 * 60 * 60;

export interface MiniAppSession {
  /** Логин — чьи задания «мои» и чьё сообщение справа. */
  userId: number;
  fullName: string;
  /** Язык карточки — на нём Mini App и заговорит. */
  language: Language;
}

/**
 * Вход в Mini App из Telegram. Личность подтверждает подпись `initData`;
 * взамен выдаётся токен Mini App: им не открыть ничего, кроме маршрутов с
 * @MiniAppScope() (TokenScopeGuard) — КПД, заданий и чатов.
 *
 * Кабинет для входа не нужен: без него человек пишет КПД и ведёт задания, а
 * раздел чатов сам объясняет, почему пуст.
 */
@Injectable()
export class MiniAppSessionService {
  private readonly logger = new Logger(MiniAppSessionService.name);

  constructor(
    private readonly accounts: AccountsService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async open(
    initData: string,
  ): Promise<{ token: string; session: MiniAppSession }> {
    let telegramUserId: number;
    try {
      telegramUserId = checkInitData(initData, {
        botToken: this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '',
      }).id;
    } catch (error) {
      if (!(error instanceof InitDataError)) throw error;
      // Причина — в лог: клиенту она подсказала бы, что подбирать.
      this.logger.warn(`initData Mini App отклонён: ${error.message}`);
      throw new UnauthorizedException(
        'Telegram не подтвердил вход — закройте приложение и откройте его заново',
      );
    }

    const account = await this.accounts.findActiveByTelegramChatId(
      String(telegramUserId),
    );
    if (account === null) {
      throw new ForbiddenException(
        'Этот Telegram не привязан к сотруднику — откройте бота и нажмите /start',
      );
    }
    const user = await this.users.findByUsername(loginUsernameOf(account));
    if (user === null || user.disabledAt !== null) {
      throw new ForbiddenException(
        'Ваш доступ отключён. Если это ошибка, обратитесь к администратору.',
      );
    }

    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      scope: MINIAPP_TOKEN_SCOPE,
    };
    return {
      token: this.jwt.sign(payload, { expiresIn: MINIAPP_SESSION_SECONDS }),
      session: {
        userId: user.id,
        fullName: account.fullName ?? account.username,
        language: toLanguage(account.language),
      },
    };
  }
}
