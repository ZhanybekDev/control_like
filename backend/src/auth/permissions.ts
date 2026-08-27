// Каталог прав. Живёт в коде, а не в базе, намеренно: право — это то, что
// реально проверяет конкретный маршрут. Право, которого нет ни на одном
// маршруте, — пустая галочка в интерфейсе, поэтому выдумать его из админки
// нельзя. Из базы редактируется только распределение прав по ролям.
//
// Раздел здесь — это модуль бэкенда, а НЕ страница интерфейса. Расхождение
// есть и оно осознанное: «Графики смен» показываются на странице
// «Конфигурация», но живут в attendance-admin.controller.ts, поэтому правит их
// тот, у кого `attendance.manage`. Подробности — в docs/ROLES.md.

// Именованная операция сверх пары view/manage. Нужна там, где «смотреть» и
// «менять» не описывают реальную границу: рассылку по сотрудникам может
// запускать администратор, но не кадровик, хотя контракты кадровик правит.
export interface ExtraOperation {
  readonly code: string;
  readonly name: string;
  readonly hint: string;
}

export interface PermissionSection {
  readonly code: string;
  readonly name: string;
  // Что физически попадает в раздел — читают и админ в матрице, и разработчик
  // в документации.
  readonly hint: string;
  readonly extras: readonly ExtraOperation[];
}

export const PERMISSION_SECTIONS: readonly PermissionSection[] = [
  {
    code: 'accounts',
    name: 'Пользователи',
    hint: 'Карточки сотрудников, логины, заявки на регистрацию, аватары, назначение ролей.',
    extras: [],
  },
  {
    code: 'monitoring',
    name: 'Мониторинг',
    hint: 'Посты Instagram и проверка лайков, подключение аккаунта Instagram, задачи скрапера.',
    extras: [],
  },
  {
    code: 'attendance',
    name: 'Активность',
    hint: 'Учёт прихода и ухода, смены, селфи, выгрузка в CSV и графики смен по подразделениям (тайл «Графики смен» на странице «Конфигурация» — тоже отсюда).',
    extras: [],
  },
  {
    code: 'contracts',
    name: 'Контракты',
    hint: 'Реестр трудовых договоров: сроки, продление, расторжение.',
    extras: [
      {
        code: 'notify',
        name: 'Ручная рассылка',
        hint: 'Разослать сотрудникам предупреждения об истекающих контрактах прямо сейчас, не дожидаясь ежедневного прогона.',
      },
    ],
  },
  {
    code: 'cv',
    name: 'Анкеты',
    hint: 'Анкеты кандидатов: персональные данные, фотографии, сканы документов, статусы.',
    extras: [],
  },
  {
    code: 'configuration',
    name: 'Конфигурация',
    hint: 'Справочники подразделений и должностей, предложения сотрудников.',
    extras: [],
  },
  {
    code: 'fund',
    name: 'Касса',
    hint: 'Сбор на подарки: сумма, QR, взносы и чеки, рассылка напоминаний.',
    extras: [],
  },
  {
    code: 'mailings',
    name: 'Рассылки',
    hint: 'Свои рассылки сотрудникам через бота: текст, получатели, отправка сразу или в назначенное время. Кому приходят системные письма — это не здесь, а галочками «Рассылки» на странице «Роли и доступы».',
    extras: [],
  },
  {
    code: 'roles',
    name: 'Роли и доступы',
    hint: 'Эта самая страница: создание ролей и раздача им прав.',
    extras: [],
  },
];

/**
 * Подписка на рассылку — это НЕ право.
 *
 * Право отвечает на вопрос «что человек может»: его проверяет `PermissionsGuard`
 * на маршруте. Подписка отвечает на другой — «что человеку присылать». Смешивать
 * их уже пробовали: сводка о договорах уходила по `contracts.manage` с
 * рассуждением «ведёшь контракты — значит тебе и сообщать». Рассуждение
 * разумное, следствие плохое: отписать кадровика от ежедневного письма, оставив
 * ему реестр, было нечем.
 *
 * Коды живут в своём пространстве `mail.*` и с `раздел.операция` столкнуться не
 * могут по построению. Хранятся в той же таблице `role_permission`: строка
 * «роль ↔ строковый код» там уже есть и работает, а вторая таблица принесла бы
 * свою миграцию, свой репозиторий и свою историю ошибок.
 *
 * В `ALL_PERMISSIONS` подписки НЕ входят намеренно: этот список синтезируется
 * роли с полным доступом в `RolesService.roleView`, и попади туда `mail.*`,
 * страница показала бы администратору каждую рассылку отмеченной, хотя писем
 * не будет. Подписки читаются из базы у всех ролей одинаково.
 */
export interface Mailing {
  readonly code: string;
  readonly name: string;
  readonly hint: string;
  /**
   * Получает ли эту рассылку роль, созданная только что.
   *
   * Молчание — худший из возможных ответов. Роль без подписок не отличить от
   * роли, у которой сегодня не было повода получить письмо: рассылки
   * ежедневные, и «сегодня ничего не пришло» выглядит нормально ровно до того
   * дня, когда выяснится, что не приходило никогда.
   *
   * Значения повторяют то, что расставила миграция `SeedMailingSubscriptions`
   * существующим ролям: новая роль ведёт себя как все остальные, а лишнее
   * администратор снимает галочкой. Исключение одно — сводка о договорах: она
   * адресована тем, кто их ведёт, и всегда выдавалась поимённо.
   */
  readonly defaultForNewRoles: boolean;
}

export const MAILINGS: readonly Mailing[] = [
  {
    code: 'mail.contracts',
    name: 'Договоры: сводка о сроках',
    hint: 'Ежедневное письмо о договорах, у которых истекает срок. Кто может запустить рассылку кнопкой — отдельное право «Контракты: ручная рассылка».',
    defaultForNewRoles: false,
  },
  {
    code: 'mail.birthdays',
    name: 'Дни рождения коллег',
    hint: 'Напоминание, что у кого-то из сотрудников сегодня или скоро день рождения.',
    defaultForNewRoles: true,
  },
  {
    code: 'mail.fund',
    name: 'Сбор на подарок',
    hint: 'Напоминание сдать взнос. Приходит только тем, кто ещё не сдал.',
    defaultForNewRoles: true,
  },
  {
    code: 'mail.checkin',
    name: 'Напоминание отметить приход',
    hint: 'Утреннее письмо тем, кто ещё не отметился. Роли, которые не отмечаются по должности, стоит отписать.',
    defaultForNewRoles: true,
  },
  {
    code: 'mail.workday_end',
    name: 'Напоминание завершить день',
    hint: 'Вечернее письмо тем, у кого смена всё ещё открыта.',
    defaultForNewRoles: true,
  },
  {
    code: 'mail.kpd',
    name: 'Догоняющий вопрос про КПД',
    hint: 'Утреннее письмо тем, чья смена закрылась автоматически, а отчёт остался ненаписанным.',
    defaultForNewRoles: true,
  },
  {
    code: 'mail.likes',
    name: 'Напоминание поставить лайк',
    hint: 'Приходит тем, кто не отметился под постом. Запускается кнопкой в мониторинге.',
    defaultForNewRoles: true,
  },
  {
    code: 'mail.comments',
    name: 'Напоминание оставить комментарий',
    hint: 'Приходит тем, кто не прокомментировал пост. Отдельно от лайков: это разные поводы написать человеку.',
    defaultForNewRoles: true,
  },
];

export const ALL_MAILINGS: readonly string[] = MAILINGS.map(
  (mailing) => mailing.code,
);

const MAILING_SET = new Set(ALL_MAILINGS);

export const isMailing = (value: string): boolean => MAILING_SET.has(value);

/** Подписки, которые получает только что созданная роль. */
export const DEFAULT_MAILINGS: readonly string[] = MAILINGS.filter(
  (mailing) => mailing.defaultForNewRoles,
).map((mailing) => mailing.code);

// Плоский список всех прав, из которого собирается матрица в интерфейсе и
// против которого валидируются DTO.
export const ALL_PERMISSIONS: readonly string[] = PERMISSION_SECTIONS.flatMap(
  (section) => [
    `${section.code}.view`,
    `${section.code}.manage`,
    ...section.extras.map((extra) => `${section.code}.${extra.code}`),
  ],
);

const PERMISSION_SET = new Set(ALL_PERMISSIONS);

export const isPermission = (value: string): boolean =>
  PERMISSION_SET.has(value);

/** Что вообще можно поставить роли галочкой: право или подписка. */
export const isGrantable = (value: string): boolean =>
  isPermission(value) || isMailing(value);

// «Менять, не видя» — бессмыслица: страница, на которую нельзя зайти, не
// редактируется. Набор прав с `manage` без `view` сервер отклоняет явной
// ошибкой и НИКОГДА не дописывает `view` молча (см. .claude/rules/no-fallbacks.md);
// форма в браузере ставит галочку сама, чтобы человек до этой ошибки не дошёл.
export const findManageWithoutView = (
  permissions: readonly string[],
): string[] => {
  const granted = new Set(permissions);
  return PERMISSION_SECTIONS.filter(
    (section) =>
      granted.has(`${section.code}.manage`) &&
      !granted.has(`${section.code}.view`),
  ).map((section) => section.name);
};

// Право, без которого некому раздавать права. Вынесено в константу, потому что
// на него завязана защита от self-lockout в нескольких местах.
export const ROLES_MANAGE = 'roles.manage';
