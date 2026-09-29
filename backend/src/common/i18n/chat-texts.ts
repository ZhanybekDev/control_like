import * as ru from '../../chat/chat.texts';
import { toLanguage, type Language } from '../language.constants';
import * as ky from './chat.ky';

/** Форма набора — чтобы кыргызский не сверялся с русскими литералами. */
export interface ChatTexts {
  readonly threadTitle: (cabinetNumber: string, cabinetName: string) => string;
  readonly messageLine: (
    authorName: string,
    cabinetNumber: string | null,
    preview: string,
  ) => string;
  readonly PREVIEW_PHOTO: string;
  readonly PREVIEW_VIDEO: string;
  readonly previewAlbum: (count: number) => string;
  readonly previewFile: (name: string) => string;
  readonly previewTask: (title: string) => string;
  readonly previewTaskStatus: (title: string, status: string) => string;
  readonly OPEN_BUTTON: string;
  readonly taskAssignedTitle: (authorName: string) => string;
  readonly taskDeadline: (date: string) => string;
  readonly TASK_NO_DEADLINE: string;
  readonly taskStatusTitle: (actorName: string) => string;
  readonly taskStatusLabel: (status: string) => string;
  readonly digestTitle: (count: number) => string;
  readonly CHAT_APP_PROMPT: string;
  readonly CHAT_APP_BUTTON: string;
  readonly CHAT_APP_UNAVAILABLE: string;
}

const CATALOGS: Record<Language, ChatTexts> = { ru, ky };

/** Тексты на языке сотрудника; незнакомый язык — русский, исходный набор. */
export function chatTexts(language: string | null | undefined): ChatTexts {
  return CATALOGS[toLanguage(language)];
}
