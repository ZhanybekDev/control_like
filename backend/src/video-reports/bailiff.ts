import type { Account } from '../accounts/entities/account.entity';

/**
 * Должности судисполнителей — единственное место, где живёт этот список.
 *
 * Судисполнитель сдаёт КПД видеоотчётами о выездах, а не текстом (решение
 * владельца 2026-11-18). Новая должность судисполнителя — правка здесь.
 */
export const BAILIFF_POSITIONS: readonly string[] = [
  'Сот аткаруучу',
  'Улук сот аткаруучу',
  'Сот аткаруучунун м.а.',
  'Улук сот аткаруучу (м.а.)',
];

const BAILIFF_SET = new Set(BAILIFF_POSITIONS);

export function isBailiff(account: Pick<Account, 'position'>): boolean {
  return account.position !== null && BAILIFF_SET.has(account.position);
}
