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
