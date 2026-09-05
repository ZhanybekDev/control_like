import * as bcrypt from 'bcrypt';
import { MigrationInterface, QueryRunner } from 'typeorm';

/** ПИН владельца системы. Логин ищется по нему, а не по имени: имя меняется. */
const OWNER_PIN = '20910200300383';

// Те же значения, что у `UsersService`: логин, заведённый автоматически,
// получает общий пароль и обязан сменить его при первом входе.
const BCRYPT_ROUNDS = 10;
const DEFAULT_PASSWORD = '123456';

interface LoginRow {
  username: string;
}

/**
 * Владелец системы — логин, который нельзя понизить и нельзя удалить.
 *
 * Роль `admin` уже даёт полный доступ, но администраторы в ней равны: любой из
 * них может снять роль с любого другого, включая того, кто систему и завёл.
 * Единственной защитой был запрет менять роль САМОМУ СЕБЕ, а он от чужой руки
 * не спасает. Флаг ставит одного человека выше остальных: он меняет роли всем,
 * его роль не меняет никто.
 *
 * Флаг живёт на логине (`user`), а не на роли: роль — это данные, её выдают из
 * интерфейса, и «неприкосновенная роль» досталась бы второму человеку первым же
 * назначением. Логин же переезжает вместе с человеком (`renameLogin` при смене
 * Telegram-хэндла сохраняет строку), поэтому флаг переживает смену хэндла.
 *
 * Частичный уникальный индекс держит инвариант «владелец ровно один» в базе, а
 * не в коде: два владельца означали бы, что каждый может понизить другого, и
 * защита исчезла бы ровно в тот момент, когда она нужна.
 */
export class AddUserIsOwner1786500000000 implements MigrationInterface {
  name = 'AddUserIsOwner1786500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ADD "isOwner" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_user_single_owner" ON "user" ("isOwner") WHERE "isOwner"`,
    );

    // Пустая база — это новая установка (в том числе та, что поднимают тесты):
    // владельца там ещё нет и быть не может, помечать нечего. Отличается она
    // именно отсутствием ЛЮБЫХ аккаунтов, а не отсутствием нужного.
    const [{ count }] = (await queryRunner.query(
      `SELECT count(*)::int AS count FROM "account"`,
    )) as { count: number }[];
    if (count === 0) return;

    // Логин выводится из аккаунта так же, как это делает `loginUsernameFor`.
    const logins = (await queryRunner.query(
      `
      SELECT lower(COALESCE(a."telegramUsername", a."username")) AS username
      FROM "account" a
      WHERE a."pin" = $1
      `,
      [OWNER_PIN],
    )) as LoginRow[];

    // База с людьми, но без владельца — не «новая установка», а расхождение с
    // тем, ради чего колонка заводится. Пропустить молча значит выкатить защиту,
    // которая никого не защищает, и узнать об этом в день, когда она понадобится.
    if (logins.length !== 1) {
      throw new Error(
        `Владельца по ПИНу ${OWNER_PIN} найти не удалось: аккаунтов с таким ПИНом ${logins.length}, а нужен ровно один`,
      );
    }

    const login = logins[0].username;

    // Роль владельца — та, что даёт полный доступ. Берётся из базы, а не по коду
    // 'admin': роли заводит администратор, и код суперпользовательской роли —
    // данные, а не константа.
    const [superuserRole] = (await queryRunner.query(
      `SELECT "code" FROM "role" WHERE "isSuperuser" ORDER BY "id" LIMIT 1`,
    )) as { code: string }[];
    if (!superuserRole) {
      throw new Error(
        'Нет ни одной роли с полным доступом — владельцу нечего присвоить',
      );
    }

    // Логина может ещё не быть: аккаунт заведён, а человек ни разу не входил
    // (так выглядит любая копия базы, снятая до его первого входа). Тогда логин
    // заводится здесь — ровно так же, как это сделал бы первый вход: общий
    // временный пароль и требование сменить его. Без строки в `user` пометить
    // владельца нечем, а защита, которую нечем пометить, не существует.
    await queryRunner.query(
      `
      INSERT INTO "user" ("username", "passwordHash", "role", "mustChangePassword", "isOwner")
      VALUES ($1, $2, $3, true, true)
      ON CONFLICT ("username") DO UPDATE
        SET "isOwner" = true,
            "role" = EXCLUDED."role",
            "disabledAt" = NULL
      `,
      [
        login,
        await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS),
        superuserRole.code,
      ],
    );

    // Проверка отдельным запросом, а не по числу изменённых строк: форма ответа
    // зависит от драйвера, а вопрос здесь один — стоит ли в базе ровно один
    // владелец, и тот ли это человек.
    const owners = (await queryRunner.query(
      `SELECT "username" FROM "user" WHERE "isOwner"`,
    )) as { username: string }[];
    if (owners.length !== 1 || owners[0].username !== login) {
      throw new Error(
        `Владельцем должен быть ровно один логин "${login}", а помечено: ${
          owners.map((row) => row.username).join(', ') || 'ни одного'
        }`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_user_single_owner"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "isOwner"`);
  }
}
