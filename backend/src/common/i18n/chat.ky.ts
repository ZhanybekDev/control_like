/**
 * Кыргызские тексты чата. Зеркалит `chat/chat.texts.ts`: русский там исходный,
 * правка смысла переносится сюда руками, состав сверяет `chat-texts.spec.ts`.
 */

export const threadTitle = (
  cabinetNumber: string,
  cabinetName: string,
): string => `${cabinetNumber}-каб. · ${cabinetName}`;

export const messageLine = (
  authorName: string,
  cabinetNumber: string | null,
  preview: string,
): string =>
  cabinetNumber === null
    ? `${authorName}: ${preview}`
    : `${authorName} (${cabinetNumber}-каб.): ${preview}`;

export const PREVIEW_PHOTO = 'Сүрөт';
export const PREVIEW_VIDEO = 'Видео';
export const previewAlbum = (count: number): string => `Альбом · ${count}`;
export const previewFile = (name: string): string => `Файл: ${name}`;
export const previewTask = (title: string): string => `Тапшырма: ${title}`;
export const previewTaskStatus = (title: string, status: string): string =>
  `«${title}» — ${status}`;

export const OPEN_BUTTON = 'Ачуу';

export const taskAssignedTitle = (authorName: string): string =>
  `${authorName} жаңы тапшырма берди`;
export const taskDeadline = (date: string): string => `Мөөнөтү: ${date}`;
export const TASK_NO_DEADLINE = 'Мөөнөтсүз';
export const taskStatusTitle = (actorName: string): string =>
  `${actorName}: тапшырманын жаңы статусу`;

// Те же слова, что у фронтенда в `tasks.status` кыргызского каталога.
const TASK_STATUS_LABELS: Record<string, string> = {
  Новое: 'Жаңы',
  'В работе': 'Иште',
  Выполнено: 'Аткарылды',
  Принято: 'Кабыл алынды',
};
export const taskStatusLabel = (status: string): string => {
  const label = TASK_STATUS_LABELS[status];
  if (label === undefined) {
    throw new Error(`Нет кыргызской подписи для статуса задачи «${status}»`);
  }
  return label;
};

export const digestTitle = (count: number): string => `Окула элек: ${count}`;

export const CHAT_APP_PROMPT =
  'Кабинеттердин чаты — аны төмөнкү баскыч менен ачыңыз.';
export const CHAT_APP_BUTTON = 'Чатты ачуу';
export const CHAT_APP_UNAVAILABLE =
  'Telegram’дагы чат азырынча туташтырыла элек — ал сайттын «Чаттар» бөлүмүндө ачык.';
