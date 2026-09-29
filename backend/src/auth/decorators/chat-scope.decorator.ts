import { SetMetadata } from '@nestjs/common';

export const CHAT_SCOPE_KEY = 'chatScope';

/**
 * Маршрут открыт и токену Mini App чата. Без декоратора такой токен получает
 * 403 (TokenScopeGuard): им входят из Telegram, и утёкший токен не должен
 * открывать ничего, кроме чата.
 */
export const ChatScope = () => SetMetadata(CHAT_SCOPE_KEY, true);
