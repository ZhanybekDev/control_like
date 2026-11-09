import { ConflictException, HttpStatus } from '@nestjs/common';

// Машиночитаемая причина в теле 409: интерфейс показывает по ней свой текст на
// языке пользователя, а не серверную русскую строку.
export const CONFLICT_LOGIN_TAKEN = 'LOGIN_TAKEN';

/**
 * Ключ логина, который получила бы карточка, уже принадлежит другому человеку.
 *
 * Ключ логина — Telegram-хэндл, а без него Instagram-логин (`loginUsernameOf`).
 * По нему `/newpassword`, вход по номеру и Mini App находят логин, поэтому
 * карточка, севшая на чужой ключ, получает чужой пароль и чужие права. Запись
 * отказывает до любой мутации: позже (в `renameLogin`) карточка уже сохранена.
 *
 * Имя общее, а не про Telegram: отказ бывает и при заведении карточки с
 * Instagram-логином, равным чужому ключу, и при его правке администратором.
 * Отдельный класс, а не голый `ConflictException`: бот отвечает на него своим
 * текстом, а не «уже в списке».
 */
export class LoginTakenException extends ConflictException {
  constructor(loginKey: string) {
    super({
      statusCode: HttpStatus.CONFLICT,
      code: CONFLICT_LOGIN_TAKEN,
      message: `Логин "${loginKey}" уже занят другим сотрудником`,
    });
  }
}
