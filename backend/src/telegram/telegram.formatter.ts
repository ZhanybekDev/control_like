import type { Account } from '../accounts/entities/account.entity';
import type { NonCommentersResult } from '../monitoring/monitoring.service';

export function formatAccountList(accounts: Account[]): string {
  if (accounts.length === 0) {
    return 'Список пуст. Добавь логин командой: /add <username> <phone>';
  }
  const lines = accounts.map(
    (a) =>
      `${a.isActive ? '🟢' : '⚪️'} @${a.username}${a.fullName ? ` — ${a.fullName}` : ''}` +
      `${a.telegramUsername ? ` · TG @${a.telegramUsername}` : ''} · ${a.phone}`,
  );
  return `Аккаунты (${accounts.length}):\n${lines.join('\n')}`;
}

export function formatNonCommenters(result: NonCommentersResult): string {
  if (!result.found) {
    return '⚠️ Пост не отслеживается. Добавьте его в мониторинге и нажмите «Обновить», затем повторите команду.';
  }
  if (result.neverChecked) {
    return '⚠️ По этому посту ещё нет данных о комментариях — они появятся после ближайшей синхронизации (до 15 минут) или после «Обновить» в мониторинге.';
  }
  if (result.everyoneCommented) {
    return '✅ Все активные аккаунты оставили комментарий под постом.';
  }

  const withTag = result.nonCommenters.filter((a) => a.telegramUsername);
  const withoutTag = result.nonCommenters.filter((a) => !a.telegramUsername);

  const parts = ['🔔 Не оставили комментарий под постом:', result.postUrl];
  if (withTag.length > 0) {
    parts.push('', withTag.map((a) => `@${a.telegramUsername}`).join(' '));
  }
  if (withoutTag.length > 0) {
    const names = withoutTag
      .map((a) =>
        a.fullName ? `${a.fullName} (@${a.username})` : `@${a.username}`,
      )
      .join(', ');
    parts.push('', `⚠️ Без Telegram-логина: ${names}`);
  }
  parts.push('', 'Просьба оставить комментарий 🙏');
  return parts.join('\n');
}
