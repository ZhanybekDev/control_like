import { MigrationInterface, QueryRunner } from 'typeorm';

// Роли переезжают из union-типа в коде в таблицу. Колонка `user.role` при этом
// не меняется — она была varchar и осталась varchar, но получила внешний ключ
// на `role.code`. Поэтому таблицу `user` перезаписывать не нужно: значения
// 'admin' / 'hr' / 'user' становятся валидными в тот момент, когда эти три роли
// засеяны ниже.
//
// Права засеяны РОВНО те, что были на хардкоде, без единого лишнего:
//   admin — isSuperuser, то есть всё, включая права, которых ещё нет;
//   hr    — только контракты (анкеты кандидатов и ручная рассылка ему были
//           закрыты декораторами `@Roles('admin')` и остаются закрытыми);
//   user  — ничего, и это роль по умолчанию для новых логинов.
const SEED: readonly {
  code: string;
  name: string;
  isSystem: boolean;
  isSuperuser: boolean;
  isDefault: boolean;
  permissions: readonly string[];
}[] = [
  {
    code: 'admin',
    name: 'Администратор',
    isSystem: true,
    isSuperuser: true,
    isDefault: false,
    permissions: [],
  },
  {
    code: 'hr',
    name: 'Кадровик',
    isSystem: false,
    isSuperuser: false,
    isDefault: false,
    permissions: ['contracts.view', 'contracts.manage'],
  },
  {
    code: 'user',
    name: 'Сотрудник',
    isSystem: true,
    isSuperuser: false,
    isDefault: true,
    permissions: [],
  },
];

interface InsertedRole {
  id: number;
}

export class CreateRoles1785500000000 implements MigrationInterface {
  name = 'CreateRoles1785500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "role" (
        "id" SERIAL NOT NULL,
        "code" character varying NOT NULL,
        "name" character varying NOT NULL,
        "isSystem" boolean NOT NULL DEFAULT false,
        "isSuperuser" boolean NOT NULL DEFAULT false,
        "isDefault" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_role_code" UNIQUE ("code"),
        CONSTRAINT "PK_role" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "role_permission" (
        "id" SERIAL NOT NULL,
        "roleId" integer NOT NULL,
        "permission" character varying NOT NULL,
        CONSTRAINT "UQ_role_permission" UNIQUE ("roleId", "permission"),
        CONSTRAINT "PK_role_permission" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_role_permission_role" ON "role_permission" ("roleId")`,
    );
    await queryRunner.query(`
      ALTER TABLE "role_permission"
      ADD CONSTRAINT "FK_role_permission_role"
      FOREIGN KEY ("roleId") REFERENCES "role"("id") ON DELETE CASCADE
    `);

    for (const role of SEED) {
      const inserted: InsertedRole[] = (await queryRunner.query(
        `INSERT INTO "role" ("code", "name", "isSystem", "isSuperuser", "isDefault")
         VALUES ($1, $2, $3, $4, $5) RETURNING "id"`,
        [role.code, role.name, role.isSystem, role.isSuperuser, role.isDefault],
      )) as InsertedRole[];
      const roleId = inserted[0].id;
      for (const permission of role.permissions) {
        await queryRunner.query(
          `INSERT INTO "role_permission" ("roleId", "permission") VALUES ($1, $2)`,
          [roleId, permission],
        );
      }
    }

    // Страховка на случай логина с ролью, которой нет среди засеянных: без неё
    // внешний ключ не встанет, а падать посреди миграции с невнятной ошибкой
    // Postgres хуже, чем сказать заранее.
    const orphans = (await queryRunner.query(
      `SELECT DISTINCT u."role" FROM "user" u
       LEFT JOIN "role" r ON r."code" = u."role"
       WHERE r."id" IS NULL`,
    )) as { role: string }[];
    if (orphans.length > 0) {
      throw new Error(
        `В таблице "user" есть роли, которых нет в сиде: ${orphans
          .map((row) => row.role)
          .join(', ')}. Добавьте их в SEED этой миграции и повторите.`,
      );
    }

    // ON UPDATE CASCADE — переименование кода роли доедет до пользователей само.
    // ON DELETE RESTRICT — роль с сотрудниками не удаляется на уровне базы, даже
    // если проверка в сервисе однажды окажется обойдена.
    await queryRunner.query(`
      ALTER TABLE "user"
      ADD CONSTRAINT "FK_user_role_code"
      FOREIGN KEY ("role") REFERENCES "role"("code") ON UPDATE CASCADE ON DELETE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" DROP CONSTRAINT "FK_user_role_code"`,
    );
    await queryRunner.query(`DROP TABLE "role_permission"`);
    await queryRunner.query(`DROP TABLE "role"`);
  }
}
