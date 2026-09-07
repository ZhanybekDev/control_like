/**
 * То же правило, что в `secondment.ts`, но выражением SQL.
 *
 * Две реализации здесь неизбежны: ночное автозакрытие и подбор аудитории
 * рассылки фильтруют в базе, и вытащить ради этого всю таблицу в память было бы
 * хуже. Живут они рядом, а тест `secondment.sql.spec.ts` сверяет их ответы на
 * одном наборе — иначе правила разойдутся на первой же правке.
 */

/**
 * Подразделение, где сотрудник работает на дату `:onDate`.
 *
 * @param alias алиас таблицы `account` в запросе.
 */
export function effectiveSubdivisionSql(alias: string): string {
  return `CASE
    WHEN ${alias}."secondedTo" IS NOT NULL
      AND ${alias}."secondedFrom" IS NOT NULL
      AND :onDate >= ${alias}."secondedFrom"
      AND (${alias}."secondedUntil" IS NULL OR :onDate <= ${alias}."secondedUntil")
    THEN ${alias}."secondedTo"
    ELSE ${alias}."pssiName"
  END`;
}

/** Тот же выбор для запросов на нумерованных параметрах (`$1`, `$2`, …). */
export function effectiveSubdivisionSqlPositional(
  alias: string,
  parameter: number,
): string {
  return `CASE
    WHEN ${alias}."secondedTo" IS NOT NULL
      AND ${alias}."secondedFrom" IS NOT NULL
      AND $${parameter} >= ${alias}."secondedFrom"
      AND (${alias}."secondedUntil" IS NULL OR $${parameter} <= ${alias}."secondedUntil")
    THEN ${alias}."secondedTo"
    ELSE ${alias}."pssiName"
  END`;
}
