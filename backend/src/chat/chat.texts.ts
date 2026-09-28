/**
 * Тексты чата, которые сервер пишет человеку сам: уведомления в колокольчик,
 * Web Push и Telegram. Русский — исходный набор; кыргызский зеркалит его в
 * `common/i18n/chat.ky.ts`, состав наборов сверяет `chat-texts.spec.ts`.
 */

export const threadTitle = (
  cabinetNumber: string,
  cabinetName: string,
): string => `Каб. ${cabinetNumber} · ${cabinetName}`;

export const messageLine = (
  authorName: string,
  cabinetNumber: string | null,
  preview: string,
): string =>
  cabinetNumber === null
    ? `${authorName}: ${preview}`
    : `${authorName} (каб. ${cabinetNumber}): ${preview}`;

export const PREVIEW_PHOTO = 'Фото';
export const PREVIEW_VIDEO = 'Видео';
export const previewAlbum = (count: number): string => `Альбом · ${count}`;
export const previewFile = (name: string): string => `Файл: ${name}`;
export const previewTask = (title: string): string => `Задача: ${title}`;
export const previewTaskStatus = (title: string, status: string): string =>
  `«${title}» — ${status}`;

export const OPEN_BUTTON = 'Открыть';

export const taskAssignedTitle = (authorName: string): string =>
  `Новая задача от ${authorName}`;
export const taskDeadline = (date: string): string => `Срок: ${date}`;
export const TASK_NO_DEADLINE = 'Без срока';
export const taskStatusTitle = (actorName: string): string =>
  `${actorName}: новый статус задачи`;

export const digestTitle = (count: number): string =>
  `Непрочитанные сообщения: ${count}`;
