import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ПИН уходит и из срочных контрактов вместе со своим индексом.
 *
 * Он был единственным ключом человека для проверки пересечения сроков; проверки
 * больше нет, и колонка без потребителей не нужна.
 *
 * `down` возвращает колонку и индекс пустыми: значения ПИНов не
 * восстанавливаются — их больше негде взять.
 */
export class RemoveContractPin1793410000000 implements MigrationInterface {
  name = 'RemoveContractPin1793410000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "employment_contract_pin_idx"`);
    await q.query(`ALTER TABLE "employment_contract" DROP COLUMN "pin"`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "employment_contract" ADD COLUMN "pin" VARCHAR`);
    await q.query(
      `CREATE INDEX "employment_contract_pin_idx" ON "employment_contract" ("pin")`,
    );
  }
}
