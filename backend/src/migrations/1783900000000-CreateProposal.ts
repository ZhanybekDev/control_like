import { MigrationInterface, QueryRunner } from 'typeorm';

// User-submitted proposals (suggestions) reviewed by admins on the Configuration
// page. Deleting a user removes their proposals; the author FK is indexed so that
// cascade doesn't sequentially scan the table.
export class CreateProposal1783900000000 implements MigrationInterface {
  name = 'CreateProposal1783900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "proposal" (
        "id" SERIAL NOT NULL,
        "description" text NOT NULL,
        "status" character varying NOT NULL DEFAULT 'in_progress',
        "authorId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_proposal" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "proposal"
        ADD CONSTRAINT "FK_proposal_author"
        FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_proposal_authorId" ON "proposal" ("authorId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "proposal"`);
  }
}
