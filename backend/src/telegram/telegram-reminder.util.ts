// Текст напоминания о посте в личку. Общий для команды /notify и кнопки
// «Отправить напоминание» в вебе.
export function buildTelegramReminder(
  postUrl: string,
  fullName: string | null,
): string {
  const greeting = fullName ? `Здравствуйте, ${fullName}!\n` : '';
  return `${greeting}🔔 Напоминание: загляните под пост и поддержите его 👍\n${postUrl}`;
}
