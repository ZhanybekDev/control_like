import { useState } from 'react'
import type { RosterChangesPayload, RosterEntry } from '@/entities/mandatory-notice'
import { isValidKgPhone, normalizeKgPhone } from '@/shared/lib'

/**
 * Правки старшего в списке состава ПССИ. Живут только в окне и попадают
 * лишь в документ Word — на сервер ничего не уходит: исправленный список
 * старший отправляет ответственному, а карточки правит кадровик.
 */
export interface RosterDraft {
  /** Вычеркнутые — уволились или больше не работают в ПССИ. */
  removed: ReadonlySet<number>
  /**
   * Отметка «откомандирован»: куда (у прикомандированного к нам — откуда).
   * Есть и у тех, о чьей командировке сайт уже знает, — тогда это поправка.
   */
  seconded: ReadonlyMap<number, string>
  added: readonly AddedPerson[]
}

/** Сотрудник, которого нет на сайте; телефон необязателен. */
export interface AddedPerson {
  key: number
  fullName: string
  position: string
  /** Как в поле ввода: «+996 (509) 31-13-22» или пусто. */
  phone: string
}

export type AddedProblem = 'noName' | 'noPosition' | 'badPhone' | 'duplicate'

export const EMPTY_DRAFT: RosterDraft = {
  removed: new Set(),
  seconded: new Map(),
  added: [],
}

export function hasChanges(draft: RosterDraft): boolean {
  return (
    draft.removed.size > 0 ||
    draft.seconded.size > 0 ||
    draft.added.some((person) => !isBlankPerson(person))
  )
}

/** Цифры номера без кода страны: в пустом поле телефона остаётся только «+996». */
function nationalDigits(phone: string): string {
  return phone.replace(/\D/g, '').replace(/^996/, '')
}

/**
 * Строка только что добавлена «+» и ещё не тронута. Такая не считается
 * правкой, не ругается и в документ не идёт.
 */
export function isBlankPerson(person: AddedPerson): boolean {
  return (
    person.fullName.trim() === '' &&
    person.position === '' &&
    nationalDigits(person.phone) === ''
  )
}

/** Добавленные, которые хоть что-то заполнили. */
export function filledAdded(draft: RosterDraft): AddedPerson[] {
  return draft.added.filter((person) => !isBlankPerson(person))
}

/** ФИО для сравнения: регистр, «ё», лишние пробелы не важны. */
export function nameKey(name: string): string {
  // «ё» → «е»; кодами — чтобы проверка надписей не приняла это за текст интерфейса.
  return name
    .toLocaleLowerCase('ru')
    .replace(/\u0451/g, '\u0435')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Номер для сравнения: цифры без кода страны — «0509…» и «+996509…» один номер. */
function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(-9)
}

/**
 * Кто уже есть в списке под тем же ФИО или номером: сотрудник сайта или
 * добавленный раньше. `null` — повтора нет.
 */
export function findDuplicate(
  person: AddedPerson,
  roster: readonly RosterEntry[],
  added: readonly AddedPerson[],
): string | null {
  const name = nameKey(person.fullName)
  const phone = phoneKey(person.phone)
  const same = (otherName: string | null, otherPhone: string | null): boolean =>
    (name !== '' && otherName !== null && nameKey(otherName) === name) ||
    (phone.length === 9 && otherPhone !== null && phoneKey(otherPhone) === phone)
  const onSite = roster.find((entry) => same(entry.fullName, entry.phone))
  if (onSite !== undefined) return onSite.fullName ?? onSite.phone
  const earlier = added
    .slice(0, added.findIndex((other) => other.key === person.key))
    .find((other) => same(other.fullName, other.phone))
  return earlier === undefined ? null : earlier.fullName
}

/** Номер введён, но это не номер KG. Пустой номер допустим. */
export function hasBadPhone(person: AddedPerson): boolean {
  return nationalDigits(person.phone) !== '' && !isValidKgPhone(person.phone)
}

/** Что мешает добавленному попасть в документ; пустой список — всё в порядке. */
export function addedProblems(
  person: AddedPerson,
  roster: readonly RosterEntry[],
  added: readonly AddedPerson[],
): AddedProblem[] {
  const problems: AddedProblem[] = []
  if (isBlankPerson(person)) return problems
  if (person.fullName.trim() === '') problems.push('noName')
  if (person.position === '') problems.push('noPosition')
  if (hasBadPhone(person)) problems.push('badPhone')
  if (findDuplicate(person, roster, added) !== null) problems.push('duplicate')
  return problems
}

/**
 * Что мешает отправить правки. Повтор и неверный номер видны сразу в своей
 * строке; пустые ФИО и должность подсвечиваются только после «Готово».
 */
export function draftProblems(
  roster: readonly RosterEntry[],
  draft: RosterDraft,
): { invalid: boolean; incomplete: boolean } {
  const problems = draft.added.flatMap((person) =>
    addedProblems(person, roster, draft.added),
  )
  return {
    invalid: problems.some((problem) => problem === 'duplicate' || problem === 'badPhone'),
    incomplete: problems.some((problem) => problem === 'noName' || problem === 'noPosition'),
  }
}

/** Состояние правок и действия над ним. */
export function useRosterDraft() {
  const [draft, setDraft] = useState<RosterDraft>(EMPTY_DRAFT)
  const [nextKey, setNextKey] = useState(1)

  return {
    draft,
    toggleRemoved: (accountId: number): void =>
      setDraft((current) => {
        const removed = new Set(current.removed)
        if (!removed.delete(accountId)) removed.add(accountId)
        return { ...current, removed }
      }),
    setSeconded: (accountId: number, pssiName: string | null): void =>
      setDraft((current) => {
        const seconded = new Map(current.seconded)
        if (pssiName === null) seconded.delete(accountId)
        else seconded.set(accountId, pssiName)
        return { ...current, seconded }
      }),
    addPerson: (): void => {
      setDraft((current) => ({
        ...current,
        added: [...current.added, { key: nextKey, fullName: '', position: '', phone: '' }],
      }))
      setNextKey((key) => key + 1)
    },
    updatePerson: (key: number, patch: Partial<Omit<AddedPerson, 'key'>>): void =>
      setDraft((current) => ({
        ...current,
        added: current.added.map((person) =>
          person.key === key ? { ...person, ...patch } : person,
        ),
      })),
    removePerson: (key: number): void =>
      setDraft((current) => ({
        ...current,
        added: current.added.filter((person) => person.key !== key),
      })),
  }
}

export type RosterDraftState = ReturnType<typeof useRosterDraft>

/** Строка таблицы документа. */
export interface DocRow {
  fullName: string
  position: string
  phone: string
  note: string
}

export interface RosterDocument {
  current: DocRow[]
  left: DocRow[]
  joined: DocRow[]
}

/** Подписи и переводы, которыми документ говорит на языке сайта. */
export interface DocumentText {
  noName: string
  position: (value: string) => string
  subdivision: (value: string) => string
  /** Примечание к командированному; `from`/`until` уже в виде ДД.ММ.ГГГГ. */
  secondedOut: (pssi: string, from: string | null, until: string | null) => string
  secondedIn: (pssi: string, from: string | null, until: string | null) => string
  joinedNote: string
}

/** «2026-10-22» → «22.10.2026». */
export function displayDate(iso: string): string {
  const [year, month, day] = iso.split('-')
  return `${day}.${month}.${year}`
}

/**
 * Документ по списку с правками: актуальный состав (с примечаниями о
 * командировках), выбывшие (вычеркнутые) и добавленные. Добавленные с
 * ошибками сюда не доходят — окно не даёт скачать, пока они есть.
 */
export function buildRosterDocument(
  roster: readonly RosterEntry[],
  draft: RosterDraft,
  text: DocumentText,
): RosterDocument {
  const row = (entry: RosterEntry, note: string): DocRow => ({
    fullName: entry.fullName ?? text.noName,
    position: entry.position === null ? '' : text.position(entry.position),
    phone: entry.phone ?? '',
    note,
  })
  const noteOf = (entry: RosterEntry): string => {
    const marked = draft.seconded.get(entry.accountId)
    const server = entry.secondment
    if (marked !== undefined) {
      const sameAsSite = server !== null && server.pssiName === marked
      const from = sameAsSite ? displayDate(server.from) : null
      const until = sameAsSite && server.until !== null ? displayDate(server.until) : null
      return server?.direction === 'in'
        ? text.secondedIn(text.subdivision(marked), from, until)
        : text.secondedOut(text.subdivision(marked), from, until)
    }
    if (server === null) return ''
    const from = displayDate(server.from)
    const until = server.until === null ? null : displayDate(server.until)
    return server.direction === 'in'
      ? text.secondedIn(text.subdivision(server.pssiName), from, until)
      : text.secondedOut(text.subdivision(server.pssiName), from, until)
  }
  const joined = filledAdded(draft).map((person) => ({
    fullName: person.fullName.trim(),
    position: text.position(person.position),
    phone: nationalDigits(person.phone) === '' ? '' : normalizeKgPhone(person.phone),
    note: text.joinedNote,
  }))
  return {
    current: [
      ...roster
        .filter((entry) => !draft.removed.has(entry.accountId))
        .map((entry) => row(entry, noteOf(entry))),
      ...joined,
    ],
    left: roster
      .filter((entry) => draft.removed.has(entry.accountId))
      .map((entry) => row(entry, '')),
    joined,
  }
}

/** Правки для сервера: то же, что попало в документ, без подписей и переводов. */
export function rosterChangesPayload(draft: RosterDraft): RosterChangesPayload {
  return {
    removed: [...draft.removed],
    seconded: [...draft.seconded].map(([accountId, pssiName]) => ({ accountId, pssiName })),
    added: filledAdded(draft).map((person) => ({
      fullName: person.fullName.trim(),
      position: person.position,
      phone: nationalDigits(person.phone) === '' ? null : normalizeKgPhone(person.phone),
    })),
  }
}
