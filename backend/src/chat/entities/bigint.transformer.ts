import type { ValueTransformer } from 'typeorm';

/**
 * `bigint` из Postgres драйвер отдаёт строкой — числа за 2^53 в JS теряли бы
 * точность. Номера сообщений и размеры файлов до этой границы не дорастут
 * (200 МБ и миллионы сообщений — это 2^28 и 2^21), поэтому в коде они числа,
 * а не строки, которые сравнивались бы лексикографически: «10» < «9».
 */
export const bigintAsNumber: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};
