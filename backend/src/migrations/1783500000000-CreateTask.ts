import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTask1783500000000 implements MigrationInterface {
  name = 'CreateTask1783500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "task" (
        "id" SERIAL NOT NULL,
        "title" character varying NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "deadline" TIMESTAMP,
        "status" character varying NOT NULL DEFAULT 'Новое',
        "assigneeId" integer NOT NULL,
        "createdById" integer NOT NULL,
        "assignedById" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_task" PRIMARY KEY ("id")
      )
    `);

    // All three participant columns cascade: a task must never survive with a
    // missing participant, and ownership must never move silently when one of
    // them is deleted.
    await queryRunner.query(`
      ALTER TABLE "task"
        ADD CONSTRAINT "FK_task_assignee"
        FOREIGN KEY ("assigneeId") REFERENCES "user"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "task"
        ADD CONSTRAINT "FK_task_createdBy"
        FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "task"
        ADD CONSTRAINT "FK_task_assignedBy"
        FOREIGN KEY ("assignedById") REFERENCES "user"("id") ON DELETE CASCADE
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_task_assigneeId" ON "task" ("assigneeId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_createdById" ON "task" ("createdById")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_assignedById" ON "task" ("assignedById")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "task"`);
  }
}
