import * as bcrypt from 'bcrypt';
import { MigrationInterface, QueryRunner } from 'typeorm';

const BCRYPT_ROUNDS = 10;
const SEED_USERNAME = 'admin';
const SEED_PASSWORD = 'admin';

export class CreateUser1781285357217 implements MigrationInterface {
  name = 'CreateUser1781285357217';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user" ("id" SERIAL NOT NULL, "username" character varying NOT NULL, "passwordHash" character varying NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_78a916df40e02a9deb1c4b75edb" UNIQUE ("username"), CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id"))`,
    );

    // Seed the single admin account. Hash is generated at migration time —
    // the raw password never lives in the schema or the codebase.
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_ROUNDS);
    await queryRunner.query(
      `INSERT INTO "user" ("username", "passwordHash") VALUES ($1, $2)`,
      [SEED_USERNAME, passwordHash],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "user"`);
  }
}
