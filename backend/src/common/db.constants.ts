// Postgres: нарушение уникального индекса.
export const PG_UNIQUE_VIOLATION = '23505';

// Проверка «запись не прошла из-за уникального индекса».
//
// Нужна везде, где перед записью стоит отдельная SELECT-проверка: проверка и
// запись идут не в одной транзакции, поэтому два одновременных запроса оба
// проходят проверку, и проигравший упирается в индекс. Такую ошибку нужно
// переводить в осмысленный 409, а не отдавать пятисоткой.
//
// TypeORM оборачивает драйверную ошибку в QueryFailedError, но код лежит и на
// самой ошибке, и на `driverError`, — проверяются оба места.
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return (
    candidate.code === PG_UNIQUE_VIOLATION ||
    candidate.driverError?.code === PG_UNIQUE_VIOLATION
  );
}
