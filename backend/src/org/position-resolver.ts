import { ConflictException, HttpStatus } from '@nestjs/common';
import { Repository } from 'typeorm';
import { isUniqueViolation } from '../common/db.constants';
import { OrgPosition } from './entities/org-position.entity';
import { DIRECTOR_SEAT_SQL, VACANT_POSITION_SQL } from './org.sql';

/** Уникальный индекс «одно место — один человек» (миграция `CreateOrgPositions`). */
export const ONE_HOLDER_PER_POSITION = 'UQ_account_position_holder';

/**
 * Должность, которая бывает в организации только одна. Её место держит
 * частичный уникальный индекс `UQ_org_position_director` (миграция
 * `CreateDirectorPosition`): строка здесь и в индексе — одна и та же.
 */
export const DIRECTOR_TITLE = 'Директор';
export const ONE_DIRECTOR = 'UQ_org_position_director';

/** Код тела 409 «директор уже есть»: интерфейс показывает свой текст с `holder`. */
export const CONFLICT_DIRECTOR_TAKEN = 'DIRECTOR_TAKEN';

/**
 * Ключ должности — как он хранится: без полей по краям и без пустых строк.
 *
 * Тримятся ОБА поля, и подразделение тоже: `CreatePositionDto` срезает у него
 * пробелы, а поле в карточке сотрудника свободное. Оставь `pssiName` как есть
 * — и «ПССИ Ош » из карточки не нашло бы вакантное «ПССИ Ош», заведённое
 * кадровиком, а завело бы рядом второй, неразличимый на глаз узел.
 */
export function positionKey(
  pssiName: string,
  title: string | null,
): { pssiName: string; title: string } | null {
  const trimmed = title?.trim() ?? '';
  return trimmed === '' ? null : { pssiName: pssiName.trim(), title: trimmed };
}

/** Место, которое карточка занимает в базе сейчас; `null` — не занимает. */
export interface HeldPosition {
  positionId: number;
}

/**
 * Место в дереве по паре «подразделение + название» из карточки.
 *
 * Зовётся при каждой записи `position` / `pssiName` аккаунта, поэтому узел
 * дерева появляется сам, как только кому-то проставили должность в карточке:
 * кадровику не приходится заводить места отдельно и следить, чтобы текст в
 * карточке совпадал с названием узла. Пустая должность — `null`: человек в
 * дереве не стоит, и его покажут в списке «без должности».
 *
 * Место персональное, и следует оно за НАЗВАНИЕМ, а не за человеком:
 *   1. карточка уже стоит на месте с этой же парой — остаётся на нём;
 *   2. иначе — самое давнее свободное место с этой парой: так преемник
 *      садится на место ушедшего и наследует его подчинённых, а вернувшийся
 *      из «без должности» — на своё прежнее;
 *   3. нет свободного — заводится новое, корнем: кому оно подчиняется,
 *      скажет кадровик, а угадывать по названию нельзя.
 * Сменилась пара — прежнее место отпускается и остаётся вакантным вместе с
 * подчинёнными: переведённый человек уносит с собой себя, а не отдел.
 * Переименовать место вместе с человеком здесь нельзя намеренно: повышенный
 * до начальника занял бы вакантное место начальника с его людьми, а не
 * превратил бы своё старое место в ещё одно «начальник» рядом.
 *
 * `held` — что карточка занимает В БАЗЕ, а не в памяти: при повторе после
 * гонки (см. `isSeatTaken`) в памяти уже лежит место, которое перехватили.
 *
 * Гонку двух карточек за одно свободное место решает база: вторая запись
 * упирается в индекс, и место ищется заново. Проверка «свободно ли» перед
 * записью от гонки не спасает — окно между ней и записью никуда не девается.
 */
export async function resolvePositionId(
  positions: Repository<OrgPosition>,
  held: HeldPosition | null,
  pssiName: string,
  title: string | null,
): Promise<number | null> {
  const key = positionKey(pssiName, title);
  if (key === null) return null;
  if (key.title === DIRECTOR_TITLE) return directorSeat(positions, held, key);

  if (held !== null) {
    const current = await positions.findOne({
      where: { id: held.positionId },
      select: { id: true, title: true, pssiName: true },
    });
    if (
      current !== null &&
      current.title === key.title &&
      current.pssiName === key.pssiName
    ) {
      return current.id;
    }
  }

  const vacant = await positions.query<{ id: number }[]>(VACANT_POSITION_SQL, [
    key.pssiName,
    key.title,
  ]);
  if (vacant.length > 0) return Number(vacant[0].id);

  const created = await positions.save(positions.create(key));
  return created.id;
}

/**
 * Место директора — единственное, сколько бы подразделений ни было.
 *
 * Обычное правило «свободное место с той же парой, иначе новое» завело бы
 * второго директора, как только должность проставят второму человеку.
 * Поэтому место ищется по одному названию: свободно или уже его — человек
 * садится; занято другим — отказ с именем того, кто на нём, чтобы кадровик
 * знал, кого сначала снять. Места ещё нет — заводится; две такие записи
 * разом упрутся в индекс, и повтор (`isSeatTaken`) найдёт уже заведённое.
 */
async function directorSeat(
  positions: Repository<OrgPosition>,
  held: HeldPosition | null,
  key: { pssiName: string; title: string },
): Promise<number> {
  const [seat] = await positions.query<{ id: number; holder: string | null }[]>(
    DIRECTOR_SEAT_SQL,
    [DIRECTOR_TITLE],
  );
  if (seat === undefined) {
    const created = await positions.save(positions.create(key));
    return created.id;
  }
  const id = Number(seat.id);
  if (held?.positionId === id || seat.holder === null) return id;
  throw new ConflictException({
    statusCode: HttpStatus.CONFLICT,
    code: CONFLICT_DIRECTOR_TAKEN,
    holder: seat.holder,
    message: `Директор может быть только один: должность занимает ${seat.holder}`,
  });
}

/**
 * Запись карточки не прошла, потому что место успели занять.
 *
 * Только эти индексы — «одно место — один человек» и «один директор»:
 * уникальность логина — другой ответ и другая судьба запроса (409), и
 * глотать её под видом гонки за место нельзя.
 */
export function isSeatTaken(error: unknown): boolean {
  if (!isUniqueViolation(error)) return false;
  const candidate = error as {
    constraint?: string;
    driverError?: { constraint?: string };
  };
  const constraint = candidate.constraint ?? candidate.driverError?.constraint;
  return constraint === ONE_HOLDER_PER_POSITION || constraint === ONE_DIRECTOR;
}
