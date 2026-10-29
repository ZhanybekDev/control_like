import type { Language } from '@/shared/i18n'

// Код роли логина — строка, а не перечисление: роли заводит администратор на
// странице «Роли и доступы». Что роль позволяет, решают её права. См.
// docs/ROLES.md.
export type AccountRole = string

/**
 * Что сотруднику можно знать о коллеге: имя, фото, день рождения и Instagram.
 * ПИН, телефон, Telegram, должность и статус подписки сюда не входят — их
 * отдаёт только полный `Account` тем, у кого есть право `accounts.view`.
 *
 * `pssiName` и `isActive` нужны не для показа: по ним лента дней рождения
 * отбирает коллег своего подразделения и пропускает выключенных.
 */
export interface DirectoryEntry {
  id: number
  fullName: string | null
  // `null` — сотрудник скрыл Instagram от коллег. Именно null, а не пустая
  // строка: «скрыл» и «не заполнен» — разные вещи, и подписи у них разные.
  username: string | null
  pssiName: string
  subdivisionId?: number
  birthDate: string | null
  isActive: boolean
  // Куда сотрудник откомандирован сегодня; `null` — он у себя. Сервер считает
  // это сам: клиенту нужно знать, кто кому коллега, а не сроки командировки.
  secondedTo: string | null
  hasAvatar: boolean
  // Метка кэша для аватара: без неё браузер показывал бы прежнее фото после
  // замены. Персональными данными не является.
  updatedAt: string
}

export interface Account {
  id: number
  username: string
  fullName: string | null
  // Unit name ("Название ПССИ"). Never null (defaults to the central office).
  pssiName: string
  subdivisionId?: number
  // Job title ("Должность"). null = not captured (legacy rows, bot-added accounts).
  position: string | null
  // Personal ID number ("ПИН") — 14 digits. null = not captured.
  pin: string | null
  // Date of birth ("Дата рождения") — ISO "YYYY-MM-DD". null = not captured.
  birthDate: string | null
  // Telegram @username for group mentions. null = not set — and often stays null
  // even for a linked employee, since a @username is optional in Telegram.
  telegramUsername: string | null
  // Chat the bot can DM. This — not the @username — is what "Telegram привязан"
  // means: without it reminders cannot be delivered.
  telegramChatId: string | null
  phone: string
  isActive: boolean
  // Работает ли сотрудник по контракту. Для всех карточек поле обязательно;
  // база задаёт false по умолчанию.
  isContractor: boolean
  // Role of the account's app-login. Present on the list endpoint (defaults to
  // 'user' when there's no login); absent on create/update responses.
  role?: AccountRole
  // Whether an avatar photo is set (served via GET /accounts/:id/avatar). Present
  // on the list endpoint; absent → treat as no avatar (initials fallback).
  hasAvatar?: boolean
  // Показывать ли Instagram-логин коллегам в справочнике. Приходит с полной
  // карточки и с `/accounts/me`; у администратора логин виден всегда.
  showsInstagram?: boolean
  // Язык, на котором система говорит с сотрудником: интерфейс сайта и сообщения
  // бота. Приходит с полной карточки; на create/update ответах отсутствует.
  language?: Language
  // Владелец системы: его роль не меняет никто и удалить его нельзя. Приходит
  // со списка аккаунтов; на create/update ответах отсутствует, и отсутствие
  // читается как «не владелец» — владелец в базе ровно один и заводится не так.
  isOwner?: boolean
  // Откомандирование: куда и на какой срок сотрудник уехал работать. Родное
  // подразделение остаётся в `pssiName` — из него уехал, в него вернётся.
  // Даты — ISO 'ГГГГ-ММ-ДД'; пустой `secondedUntil` при заданном месте означает
  // командировку без названного срока возврата.
  secondedTo?: string | null
  secondedFrom?: string | null
  secondedUntil?: string | null
  // Кабинет, где сидит сотрудник; null — ни в каком (чата у него нет).
  cabinetId?: number | null
  // Whether the account follows the subscription target. null = never checked.
  isSubscribed: boolean | null
  subscriptionCheckedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateAccountPayload {
  username: string
  fullName?: string
  pssiName?: string
  position?: string
  pin?: string
  birthDate?: string
  // null explicitly clears the stored value on update (undefined = leave as is).
  telegramUsername?: string | null
  phone: string
  isActive?: boolean
  isContractor?: boolean
  // Командировка. `null` — не пропуск, а команда: им её снимают.
  secondedTo?: string | null
  secondedFrom?: string | null
  secondedUntil?: string | null
  // null снимает с кабинета; undefined — оставить как есть.
  cabinetId?: number | null
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>

// Fields a user may edit on their OWN profile (about-me). A strict subset —
// identity (username/telegram), role and active status are never self-editable.
export interface MyProfilePayload {
  fullName?: string
  pssiName?: string
  position?: string
  pin?: string
  birthDate?: string
  phone?: string
  // Показывать ли Instagram-логин коллегам. Сам логин отсюда не меняется —
  // только решение о его видимости.
  showsInstagram?: boolean
  // Язык интерфейса. Уезжает на сервер не ради сайта — сайт помнит выбор сам, —
  // а ради бота: он читает язык из карточки.
  language?: Language
  // Свою командировку сотрудник оформляет сам: кадровик не всегда рядом, а
  // работать в другом районе человек начинает сегодня.
  secondedTo?: string | null
  secondedFrom?: string | null
  secondedUntil?: string | null
}
