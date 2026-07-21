import { MigrationInterface, QueryRunner } from 'typeorm';

// Legacy accounts (created before the position column existed, or outside the
// submission-approval flow) have an empty "Должность". The data still lives in
// their self-registration submission, so copy it over. Match on the normalized
// Instagram login (account.username === submission.instagramUsername, both
// trimmed + lowercased at write time). Per login, prefer the approved submission,
// then the most recent one, and only fill accounts whose position is still empty.
export class BackfillAccountPositionFromSubmission1782800000000 implements MigrationInterface {
  name = 'BackfillAccountPositionFromSubmission1782800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "account" a
      SET "position" = s."position"
      FROM (
        SELECT DISTINCT ON ("instagramUsername")
          "instagramUsername",
          "position"
        FROM "account_submission"
        WHERE "position" IS NOT NULL AND "position" <> ''
        ORDER BY
          "instagramUsername",
          CASE WHEN "status" = 'approved' THEN 0 ELSE 1 END,
          "createdAt" DESC
      ) s
      WHERE a."username" = s."instagramUsername"
        AND (a."position" IS NULL OR a."position" = '')
    `);
  }

  public async down(): Promise<void> {
    // Irreversible data backfill: once filled we can't tell which positions were
    // originally empty, so there is nothing safe to undo.
  }
}
