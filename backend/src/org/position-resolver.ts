import { Repository } from 'typeorm';
import { isUniqueViolation } from '../common/db.constants';
import { OrgPosition } from './entities/org-position.entity';

/** Ключ должности — как он хранится: без полей по краям и без пустых строк. */
export function positionKey(
  pssiName: string,
  title: string | null,
): { pssiName: string; title: string } | null {
  const trimmed = title?.trim() ?? '';
  return trimmed === '' ? null : { pssiName, title: trimmed };
}

/**
 * Должность по паре «подразделение + название»: найти, а нет — завести.
 *
 * Зовётся при каждой записи `position` / `pssiName` аккаунта, поэтому узел
 * дерева появляется сам, как только кому-то проставили должность в карточке:
 * кадровику не приходится заводить должности отдельно и следить, чтобы текст
 * в карточке совпадал с названием узла. Пустая должность — `null`: человек в
 * дереве не стоит, и его покажут в списке «без должности».
 *
 * Гонка двух одновременных записей одной и той же новой должности решается
 * базой: второй INSERT падает на уникальности, и тогда строка перечитывается.
 * Проверка «есть ли уже» перед вставкой от гонки не спасает — окно между
 * ней и вставкой никуда не девается.
 */
export async function resolvePositionId(
  positions: Repository<OrgPosition>,
  pssiName: string,
  title: string | null,
): Promise<number | null> {
  const key = positionKey(pssiName, title);
  if (key === null) return null;

  const existing = await positions.findOne({
    where: key,
    select: { id: true },
  });
  if (existing) return existing.id;

  try {
    const created = await positions.save(positions.create(key));
    return created.id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await positions.findOne({ where: key, select: { id: true } });
    if (!raced) throw error;
    return raced.id;
  }
}
