import * as bcrypt from 'bcrypt';
import { MigrationInterface, QueryRunner } from 'typeorm';

// Те же значения, что у `UsersService`: логин, заведённый автоматически,
// получает общий пароль и обязан сменить его при первом входе.
const BCRYPT_ROUNDS = 10;
const DEFAULT_PASSWORD = '123456';

interface CollisionRow {
  login: string;
  names: string;
}

interface AssignedRow {
  id: number;
  fullName: string | null;
  pin: string;
}

/**
 * Временный ПИН всем, у кого его нет.
 *
 * ПИН появился позже самой системы и только у центрального аппарата, поэтому
 * большинство сотрудников входили по номеру телефона. Вход по номеру убран, и
 * чтобы эти люди могли войти вообще, каждому назначается временный ПИН: `00`
 * плюс двенадцать цифр его номера.
 *
 * Почему ведущие нули. Настоящий ПИН начинается с 1 или 2 — это зашито в
 * `parsePin`. Значит ноль в начале не может встретиться у настоящего, и «ПИН
 * временный» определяется самим значением, без отдельной колонки-флага, которая
 * однажды разошлась бы со значением. После первого входа мастер обязывает
 * заменить временный ПИН настоящим.
 */
export class AssignTemporaryPins1785800000000 implements MigrationInterface {
  name = 'AssignTemporaryPins1785800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // До назначения — проверка. Логин сотрудника выводится как
    // COALESCE(telegramUsername, username), и совпадение двух аккаунтов на одном
    // логине возможно. Сегодня это безобидно: большинство этих людей никогда не
    // входили. После назначения ПИНов войдут все, ensureLoginUser заведёт логин
    // на первого, а второй по СВОЕМУ ПИНу попадёт в ЧУЖУЮ сессию — поиск по ПИНу
    // вернёт тот же логин. Разбирать такое обязан человек.
    const collisions = (await queryRunner.query(`
      SELECT lower(COALESCE("telegramUsername", "username")) AS login,
             string_agg(COALESCE("fullName", "username"), ', ') AS names
      FROM "account"
      GROUP BY 1
      HAVING count(*) > 1
    `)) as CollisionRow[];
    if (collisions.length > 0) {
      const listed = collisions
        .map((row) => `${row.login} → ${row.names}`)
        .join('; ');
      throw new Error(
        `Нельзя раздать ПИНы: несколько аккаунтов дают один логин (${listed}). ` +
          'Пока это не разобрано, второй сотрудник по своему ПИНу попал бы в чужой профиль.',
      );
    }

    // Только там, где ПИНа нет: повторный прогон ничего не перепишет, а уже
    // назначенные настоящие ПИНы остаются нетронутыми.
    const assigned = (await queryRunner.query(`
      UPDATE "account"
      SET "pin" = '00' || regexp_replace("phone", '[^0-9]', '', 'g')
      WHERE "pin" IS NULL
        AND "phone" IS NOT NULL
        AND length(regexp_replace("phone", '[^0-9]', '', 'g')) = 12
      RETURNING "id", "fullName", "pin"
    `)) as AssignedRow[];

    // Пароль 123456 приходит сам: логина у этих людей нет, и `ensureLoginUser`
    // заведёт его при первом входе с общим паролем и `mustChangePassword`. Но
    // если логин уже есть, автопровизия его не тронет — сбрасываем явно, чтобы
    // обещание «пароль 123456 у всех, кто получил временный ПИН» держалось.
    if (assigned.length > 0) {
      const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS);
      await queryRunner.query(
        `
        UPDATE "user" u
        SET "passwordHash" = $1, "mustChangePassword" = true
        FROM "account" a
        WHERE a."id" = ANY($2)
          AND u."username" = lower(COALESCE(a."telegramUsername", a."username"))
      `,
        [passwordHash, assigned.map((row) => row.id)],
      );
    }
  }

  /**
   * Откат снимает только временные ПИНы — те, что начинаются с нуля. Настоящие,
   * которые сотрудники ввели после первого входа, остаются: они не назначались
   * этой миграцией, и стирать их значило бы отобрать у людей вход.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "account" SET "pin" = NULL WHERE "pin" LIKE '0%'`,
    );
  }
}
