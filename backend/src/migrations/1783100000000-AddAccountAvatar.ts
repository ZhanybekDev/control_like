import { MigrationInterface, QueryRunner } from 'typeorm';

// Admin-uploaded avatar photo per account. The bytes live in "avatar" (bytea);
// "avatarMime" doubles as the "has avatar" flag (null = show initials instead).
export class AddAccountAvatar1783100000000 implements MigrationInterface {
  name = 'AddAccountAvatar1783100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" ADD "avatar" bytea`);
    await queryRunner.query(
      `ALTER TABLE "account" ADD "avatarMime" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "avatarMime"`);
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "avatar"`);
  }
}
