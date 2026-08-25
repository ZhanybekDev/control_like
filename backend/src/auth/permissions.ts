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
    code: 'roles',
    name: 'Роли и доступы',
    hint: 'Эта самая страница: создание ролей и раздача им прав.',
    extras: [],
  },
];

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
