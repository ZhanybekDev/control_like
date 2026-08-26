import type { EmploymentContract } from '../model/types'

/**
 * Поля, без которых договор нельзя продлить.
 *
 * Зеркало `CONTRACT_REQUIRED_FIELDS` на сервере. Копия здесь нужна, чтобы
 * кнопка гасла до запроса и объясняла причину, — решение всё равно принимает
 * сервер, и продление неполного договора он отклонит независимо от того, что
 * показал интерфейс.
 *
 * Почему именно продление стало точкой проверки: строки, перенесённые из
 * кадрового списка, пришли без ПИНа и района, а именно ПИН связывает контракты
 * одного человека — без него проверка пересечений не работает вовсе. Продление
 * — единственный момент, когда кадровик и так возвращается к строке.
 */
const REQUIRED_FIELDS: readonly {
  key: 'fullName' | 'pin' | 'position' | 'district'
  label: string
}[] = [
  { key: 'fullName', label: 'ФИО' },
  { key: 'pin', label: 'ПИН' },
  { key: 'position', label: 'должность' },
  { key: 'district', label: 'район' },
]

/** Чего не хватает в договоре, человеческими словами. Пусто — договор полон. */
export function missingContractFields(
  contract: EmploymentContract,
): string[] {
  return REQUIRED_FIELDS.filter(
    (field) => (contract[field.key] ?? '').trim() === '',
  ).map((field) => field.label)
}
