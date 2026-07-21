import { MigrationInterface, QueryRunner } from 'typeorm';

// Second-pass position backfill. Some accounts were created with a slightly
// different Instagram login than the one on their submission (typos, dot vs
// underscore, or an entirely different handle), so the username-based backfill
// (1782800000000) missed them. Their full name still matches, so fill any still
// empty position from a submission with the same "fullName" — but only when that
// name maps to a single, unambiguous position (HAVING COUNT(DISTINCT ...) = 1),
// so homonyms with conflicting titles are left untouched.
export class BackfillAccountPositionByFullName1782900000000 implements MigrationInterface {
  name = 'BackfillAccountPositionByFullName1782900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "account" a
      SET "position" = s."position"
      FROM (
        SELECT "fullName", MIN("position") AS "position"
        FROM "account_submission"
        WHERE "position" IS NOT NULL
          AND "position" <> ''
          AND "fullName" IS NOT NULL
        GROUP BY "fullName"
        HAVING COUNT(DISTINCT "position") = 1
      ) s
      WHERE a."fullName" = s."fullName"
        AND (a."position" IS NULL OR a."position" = '')
    `);
  }

  public async down(): Promise<void> {
    // Irreversible data backfill: we can't tell which positions were originally
    // empty, so there is nothing safe to undo.
  }
}
