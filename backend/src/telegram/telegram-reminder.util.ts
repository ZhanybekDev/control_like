// Текст напоминания о посте в личку. Общий для команды /notify и кнопки
// «Отправить напоминание» в вебе.
export function buildTelegramReminder(
  postUrl: string,
  fullName: string | null,
): string {
  const greeting = fullName ? `Здравствуйте, ${fullName}!\n` : '';
  return `${greeting}🔔 Напоминание: загляните под пост и поддержите его 👍\n${postUrl}`;
}

// Текст напоминания о комментарии. Отдельный от лайка: человек уже мог
// поддержать пост лайком, и просить «поддержите» второй раз — сбивать с толку.
export function buildCommentReminder(
  postUrl: string,
  fullName: string | null,
): string {
  const greeting = fullName ? `Здравствуйте, ${fullName}!\n` : '';
  return `${greeting}💬 Напоминание: под постом ещё нет вашего комментария — оставьте, пожалуйста.\n${postUrl}`;
}
