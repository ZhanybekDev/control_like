import { i18next } from '@/shared/i18n'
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
 * кадрового списка, пришли без района. Продление — единственный момент, когда
 * кадровик и так возвращается к строке.
 */
const REQUIRED_FIELDS: readonly {
  key: 'fullName' | 'position' | 'district'
  labelKey: string
}[] = [
  { key: 'fullName', labelKey: 'contracts.requiredFields.fullName' },
  { key: 'position', labelKey: 'contracts.requiredFields.position' },
  { key: 'district', labelKey: 'contracts.requiredFields.district' },
]

/** Чего не хватает в договоре, человеческими словами. Пусто — договор полон. */
export function missingContractFields(
  contract: EmploymentContract,
): string[] {
  return REQUIRED_FIELDS.filter(
    (field) => (contract[field.key] ?? '').trim() === '',
  ).map((field) => i18next.t(field.labelKey))
}
