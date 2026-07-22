import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTaskComment1783600000000 implements MigrationInterface {
  name = 'CreateTaskComment1783600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "task_comment" (
        "id" SERIAL NOT NULL,
        "taskId" integer NOT NULL,
        "authorId" integer NOT NULL,
        "text" text NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_task_comment" PRIMARY KEY ("id")
      )
    `);

    // Deleting a task takes its discussion with it; deleting a user takes their
    // comments. Neither leaves rows pointing at nothing.
    await queryRunner.query(`
      ALTER TABLE "task_comment"
        ADD CONSTRAINT "FK_task_comment_task"
        FOREIGN KEY ("taskId") REFERENCES "task"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "task_comment"
        ADD CONSTRAINT "FK_task_comment_author"
        FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE CASCADE
    `);

    // Both cascading FKs are indexed: without these, deleting a task or a user
    // sequentially scans the whole table.
    await queryRunner.query(
      `CREATE INDEX "IDX_task_comment_taskId" ON "task_comment" ("taskId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_comment_authorId" ON "task_comment" ("authorId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "task_comment"`);
  }
}
