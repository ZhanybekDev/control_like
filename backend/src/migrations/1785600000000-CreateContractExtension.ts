import { MigrationInterface, QueryRunner } from 'typeorm';

// История продлений контракта.
//
// До неё продление заводило ВТОРОЙ контракт, а прежний оставался с датой
// окончания в прошлом и без расторжения — то есть «просрочен» навсегда: он не
// уходил из счётчика и попадал в ежедневную сводку кадровику каждый день.
// Теперь договор с человеком один, у него меняется срок, а каждое изменение
// остаётся строкой здесь.
export class CreateContractExtension1785600000000 implements MigrationInterface {
  name = 'CreateContractExtension1785600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "contract_extension" (
        "id" SERIAL NOT NULL,
        "contractId" integer NOT NULL,
        "previousEndDate" character varying NOT NULL,
        "newEndDate" character varying NOT NULL,
        "number" character varying,
        "note" text,
        "extendedByUserId" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_contract_extension" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_contract_extension_contract" ON "contract_extension" ("contractId")`,
    );
    await queryRunner.query(`
      ALTER TABLE "contract_extension"
      ADD CONSTRAINT "FK_contract_extension_contract"
      FOREIGN KEY ("contractId") REFERENCES "employment_contract"("id") ON DELETE CASCADE
    `);
    // Логин может быть отключён или удалён, история продления обязана это
    // пережить: SET NULL, а не CASCADE.
    await queryRunner.query(`
      ALTER TABLE "contract_extension"
      ADD CONSTRAINT "FK_contract_extension_user"
      FOREIGN KEY ("extendedByUserId") REFERENCES "user"("id") ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "contract_extension"`);
  }
}
