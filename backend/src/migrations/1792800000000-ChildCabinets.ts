import { MigrationInterface, QueryRunner } from 'typeorm';

export class ChildCabinets1792800000000 implements MigrationInterface {
  name = 'ChildCabinets1792800000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE cabinet ADD "parentId" integer,
      ADD CONSTRAINT "FK_cabinet_parent" FOREIGN KEY ("parentId")
        REFERENCES cabinet(id) ON DELETE RESTRICT,
      ADD CONSTRAINT "CHK_cabinet_parent" CHECK ("parentId" <> id)`);
    await q.query(`CREATE INDEX "IDX_cabinet_parent" ON cabinet("parentId")`);
    // Снимки намеренно без внешних ключей: удаление автора/кабинета не стирает аудит.
    await q.query(`CREATE TABLE cabinet_access_audit (
      id bigserial PRIMARY KEY,
      kind varchar(20) NOT NULL CHECK (kind IN ('parent', 'membership')),
      operation varchar(10) NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
      "actorId" integer NOT NULL, "actorLogin" varchar NOT NULL,
      subject jsonb NOT NULL, "oldId" integer, "newId" integer,
      "oldCabinet" jsonb, "newCabinet" jsonb,
      "changedAt" timestamptz NOT NULL DEFAULT clock_timestamp()
    )`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE cabinet_access_audit`);
    await q.query(`ALTER TABLE cabinet DROP COLUMN "parentId"`);
  }
}
