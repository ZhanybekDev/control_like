/**
 * Ключ логина человека: Telegram-хэндл, а если его нет — Instagram-логин.
 *
 * Формула вынесена сюда, потому что по ней ходят два независимых места:
 * `AccountsService` (заведение и перенос логина) и `UsersService` (поиск логина
 * по входящему сообщению бота). Разъехавшись, они привели бы к тому, что один
 * заводит логин под одним именем, а другой ищет его под другим — то есть к
 * молчаливому «пользователь не найден» у существующего человека.
 */
export function loginUsernameOf(account: {
  username: string;
  telegramUsername: string | null;
}): string {
  return (account.telegramUsername ?? account.username).trim().toLowerCase();
}

/**
 * Ровно те символы, что срезает `String.prototype.trim` в `loginUsernameOf`
 * (ECMAScript WhiteSpace + LineTerminator).
 *
 * SQL-сравнение с ключом логина обязано срезать тот же набор: `btrim(x)` без
 * второго аргумента снимает только пробел, и строка с табом или неразрывным
 * пробелом по краям ускользнула бы от проверки, хотя её ключ в JS совпадает.
 * Передаётся вторым аргументом `btrim(x, :chars)` параметром запроса.
 */
export const LOGIN_TRIM_CHARACTERS =
  '\t\n\v\f\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF';
