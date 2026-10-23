/**
 * Узел оргструктуры — должность в подразделении и тот, кто её занимает.
 *
 * Узел — ДОЛЖНОСТЬ, а не человек: подчинение идёт между должностями, поэтому
 * смена руководителя не оставляет его отдел сиротами — место остаётся, и
 * преемник его занимает. Место персональное: на нём стоит один человек или
 * никого — тогда это вакансия, и в дереве она видна.
 *
 * Форма своя, а не `DirectoryEntry` с добавками: в проекте один маршрут отдаёт
 * ровно одну форму (см. комментарий у `AccountsController.directory`). Маршрут,
 * меняющий форму ответа в зависимости от того, кто спросил, — это место, где
 * однажды забудут ветку и отдадут лишнее. Телефон, Telegram и ПИН сюда не
 * попали и не попадут — их видит только тот, у кого есть `accounts.view`.
 */
export interface OrgNode {
  id: number;
  /** `null` — корень: директор либо должность, которую ещё не подвесили. */
  parentId: number | null;
  title: string;
  pssiName: string;
  /**
   * Сколько у должности подчинённых должностей.
   *
   * По должностям, а не по людям: под начальником три должности, даже если на
   * одной сейчас никого. `0` — раскрывать нечего, кнопки нет.
   */
  childCount: number;
  /** Кто занимает должность; `null` — вакансия. */
  holder: OrgHolder | null;
}

/** Человек на должности — то, что видит про коллегу любой авторизованный. */
export interface OrgHolder {
  id: number;
  fullName: string | null;
  /** Instagram-логин, либо `null`, если сотрудник скрыл его от коллег. */
  username: string | null;
  /** Подразделение на сегодня: командировка уже учтена сервером. */
  pssiName: string;
  /** Выключенный сотрудник место не освобождает — показывается приглушённым. */
  homePssiName?: string;
  isActive: boolean;
  hasAvatar: boolean;
  /** Метка кэша аватара: без неё браузер показывал бы прежнее фото после замены. */
  updatedAt: string;
  /** Название роли логина — только тем, у кого есть `accounts.view`; иначе `null`. */
  roleName: string | null;
}

/** Сотрудник, которого в дереве нет: должность в карточке не проставлена. */
export interface OrgUnplaced {
  id: number;
  fullName: string | null;
  pssiName: string;
}

/** Временное место работы; штатная должность остаётся прежней. */
export interface OrgSecondment {
  sourcePositionId: number | null;
  /** null: у подразделения нет единственного входа в штатное дерево. */
  targetPositionId: number | null;
  positionTitle: string | null;
  homePssiName: string;
  secondedTo: string;
  holder: OrgHolder;
  /** Только org.view и только за запрошенный месяц; иначе null. */
  metrics: { done: number; total: number } | null;
}
