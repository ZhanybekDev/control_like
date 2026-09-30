import type { BotCommand, LanguageCode } from 'grammy/types';
import type { Language } from '../common/language.constants';

/**
 * Команды сотрудника в меню бота. Без них у бота нет ни списка команд, ни
 * кнопки «Меню», когда кнопка КПД не поставлена, и `/chat` можно было только
 * знать наизусть. Админские команды сюда не входят: они за проверкой прав, и
 * показывать их всему штату незачем.
 */
export const EMPLOYEE_COMMANDS: Record<Language, readonly BotCommand[]> = {
  ru: [
    { command: 'chat', description: 'Чат кабинетов' },
    { command: 'day', description: 'КПД за сегодня' },
    { command: 'newpassword', description: 'Новый пароль для входа на сайт' },
    { command: 'link', description: 'Привязать Telegram по номеру' },
  ],
  ky: [
    { command: 'chat', description: 'Кабинеттердин чаты' },
    { command: 'day', description: 'Бүгүнкү ЭАК' },
    { command: 'newpassword', description: 'Сайтка кирүү үчүн жаңы сырсөз' },
    { command: 'link', description: 'Telegram’ды номер боюнча байлоо' },
  ],
};

/**
 * Язык меню выбирает сам Telegram — по языку приложения, а не по карточке
 * сотрудника: русский — общий набор, кыргызский — для приложения на
 * кыргызском.
 */
export const COMMAND_LANGUAGE_CODES: Record<
  Language,
  LanguageCode | undefined
> = {
  ru: undefined,
  ky: 'ky',
};
