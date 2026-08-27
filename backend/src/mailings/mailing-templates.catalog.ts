import {
  BOT_MORNING_FOLLOWUP,
  BOT_REMINDER_CHECKIN,
  BOT_REMINDER_CHECKOUT,
} from '../attendance/attendance.texts';
import { DIGEST_HEADER } from '../contracts/contracts.texts';

export interface Placeholder {
  readonly token: string;
  readonly hint: string;
  /**
   * Без обязательной подстановки письмо теряет смысл.
   *
   * Напоминание про пост без ссылки, сбор без суммы, предупреждение без имени —
   * это не «менее подробное» письмо, а бесполезное. Такой шаблон не сохраняется.
   */
  readonly required: boolean;
}

export interface EditableText {
  /** Код текста. У договоров их два, поэтому код текста и код рассылки — разные вещи. */
  readonly code: string;
  /** К какой рассылке относится — по ней текст группируется в интерфейсе. */
  readonly mailing: string;
  readonly name: string;
  readonly hint: string;
  /** Что уходит, пока свой текст не задан. */
  readonly body: string;
  readonly placeholders: readonly Placeholder[];
}

const NAME: Placeholder = {
  token: 'имя',
  hint: 'Имя сотрудника. Пусто, если ФИО не заполнено.',
  required: false,
};

const GREETING: Placeholder = {
  token: 'обращение',
  hint: 'Готовое приветствие «Здравствуйте, Иван!» с переводом строки. Пусто, если ФИО не заполнено, — тогда письмо начинается сразу с сути.',
  required: false,
};

const POST_LINK: Placeholder = {
  token: 'ссылка',
  hint: 'Ссылка на пост.',
  required: true,
};

/**
 * Тексты, которые администратор правит из интерфейса.
 *
 * Их девять, а рассылок восемь: у договоров два разных сообщения — ежедневная
 * сводка и адресное предупреждение по конкретному человеку. Складывать их в один
 * текст нельзя, они и пишутся по-разному.
 *
 * Встроенные тексты берутся из тех же констант, что работали до появления этой
 * таблицы: пока свой шаблон не задан, письма уходят слово в слово прежние.
 */
export const EDITABLE_TEXTS: readonly EditableText[] = [
  {
    code: 'mail.checkin',
    mailing: 'mail.checkin',
    name: 'Напоминание отметить приход',
    hint: 'Уходит утром тем, кто ещё не отметился.',
    body: BOT_REMINDER_CHECKIN,
    placeholders: [],
  },
  {
    code: 'mail.workday_end',
    mailing: 'mail.workday_end',
    name: 'Напоминание завершить день',
    hint: 'Уходит вечером тем, у кого смена всё ещё открыта.',
    body: BOT_REMINDER_CHECKOUT,
    placeholders: [],
  },
  {
    code: 'mail.kpd',
    mailing: 'mail.kpd',
    name: 'Догоняющий вопрос про КПД',
    hint: 'Уходит утром тем, чья смена закрылась автоматически, а отчёт остался ненаписанным. Ответ на это письмо бот дописывает в тот день.',
    body: BOT_MORNING_FOLLOWUP,
    placeholders: [],
  },
  {
    code: 'mail.likes',
    mailing: 'mail.likes',
    name: 'Напоминание поставить лайк',
    hint: 'Уходит тем, кто не отметился под постом — по кнопке в мониторинге или командой бота.',
    body: '{обращение}🔔 Напоминание: загляните под пост и поддержите его 👍\n{ссылка}',
    placeholders: [GREETING, NAME, POST_LINK],
  },
  {
    code: 'mail.comments',
    mailing: 'mail.comments',
    name: 'Напоминание оставить комментарий',
    hint: 'Уходит тем, кто не прокомментировал пост.',
    body: '{обращение}💬 Напоминание: под постом ещё нет вашего комментария — оставьте, пожалуйста.\n{ссылка}',
    placeholders: [GREETING, NAME, POST_LINK],
  },
  {
    code: 'mail.birthdays',
    mailing: 'mail.birthdays',
    name: 'День рождения коллеги',
    hint: 'Уходит коллегам именинника из его подразделения. Самому имениннику это письмо не приходит.',
    body:
      '🎂 Сегодня день рождения у коллеги: {имя}{должность}.\n' +
      'Исполняется {возраст}. Не забудьте поздравить!',
    placeholders: [
      { token: 'имя', hint: 'Имя именинника.', required: true },
      {
        token: 'должность',
        hint: 'Должность через запятую: «, Бухгалтер». Пусто, если не заполнена.',
        required: false,
      },
      { token: 'возраст', hint: 'Сколько исполняется.', required: false },
    ],
  },
  {
    code: 'mail.fund',
    mailing: 'mail.fund',
    name: 'Сбор на подарок',
    hint: 'Уходит тем, кто ещё не сдал. Следом за письмом бот отправляет QR отдельной картинкой — она не редактируется.',
    body:
      '💰 Сбор на дни рождения за {период}.\n' +
      'Сумма: {сумма} сом.\n' +
      'Оплатите по QR ниже и пришлите сюда скриншот чека.',
    placeholders: [
      { token: 'период', hint: 'Месяц сбора: «август 2026».', required: false },
      { token: 'сумма', hint: 'Сумма взноса в сомах.', required: true },
    ],
  },
  {
    code: 'mail.contracts.alert',
    mailing: 'mail.contracts',
    name: 'Договоры: предупреждение по сотруднику',
    hint: 'Адресное письмо о конкретном человеке, у которого заканчивается договор.',
    body:
      '⚠️ Через {срок} заканчивается контракт.\n\n' +
      '{сотрудник}\n' +
      'Срок до {дата}.\n\n' +
      'Нужно продлить или оформить расторжение — раздел «Контракты».',
    placeholders: [
      { token: 'срок', hint: 'Сколько осталось: «3 дня».', required: false },
      {
        token: 'сотрудник',
        hint: 'ФИО, а в скобках — район и должность, если заполнены.',
        required: true,
      },
      { token: 'дата', hint: 'Дата окончания договора.', required: true },
    ],
  },
  {
    code: 'mail.contracts.digest',
    mailing: 'mail.contracts',
    name: 'Договоры: заголовок сводки',
    hint: 'Первая строка ежедневной сводки. Сами списки — «просрочены» и «скоро заканчиваются» — собираются из реестра и не редактируются: пустой блок в письмо не попадает вовсе.',
    body: DIGEST_HEADER,
    placeholders: [],
  },
];

const BY_CODE = new Map(EDITABLE_TEXTS.map((text) => [text.code, text]));

export const editableText = (code: string): EditableText | null =>
  BY_CODE.get(code) ?? null;
