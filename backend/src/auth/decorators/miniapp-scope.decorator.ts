import { SetMetadata } from '@nestjs/common';

export const MINIAPP_SCOPE_KEY = 'miniAppScope';

/**
 * Маршрут открыт и токену Mini App (вход из Telegram). Без декоратора такой
 * токен получает 403 (TokenScopeGuard): утёкший из Telegram токен не должен
 * открывать ничего, кроме того, что есть в самом Mini App, — КПД, заданий и
 * чатов.
 */
export const MiniAppScope = () => SetMetadata(MINIAPP_SCOPE_KEY, true);
