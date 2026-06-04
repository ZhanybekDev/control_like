import type { Account } from '../accounts/entities/account.entity';
import type { LikeCheckResult } from '../likes/likes.service';

export function formatAccountList(accounts: Account[]): string {
  if (accounts.length === 0) {
    return 'Список пуст. Добавь логин командой: /add <username>';
  }
  const lines = accounts.map(
    (a) =>
      `${a.isActive ? '🟢' : '⚪️'} @${a.username}${a.fullName ? ` — ${a.fullName}` : ''}`,
  );
  return `Аккаунты (${accounts.length}):\n${lines.join('\n')}`;
}

export function formatCheckResult(result: LikeCheckResult): string {
  if (result.checked === 0) {
    return 'Нет активных аккаунтов для проверки. Добавь их командой /add.';
  }
  const lines = result.results.map(
    (i) => `${i.liked ? '✅' : '❌'} @${i.username}`,
  );
  let text =
    `Результат: ${result.likedCount} из ${result.checked} лайкнули\n` +
    `Всего лайков у поста: ${result.totalLikes}\n\n` +
    lines.join('\n');
  if (result.likersFetched < result.totalLikes) {
    text +=
      `\n\n⚠️ Instagram отдал ${result.likersFetched} из ${result.totalLikes} ` +
      `лайкнувших — при большом числе лайков часть могла не попасть в выборку.`;
  }
  return text;
}
