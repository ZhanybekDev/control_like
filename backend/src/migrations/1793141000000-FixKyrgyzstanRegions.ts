import { MigrationInterface, QueryRunner } from 'typeorm';

const REGIONS = [
  'Баткенская область',
  'Джалал-Абадская область',
  'Иссык-Кульская область',
  'Нарынская область',
  'Ошская область',
  'Таласская область',
  'Чуйская область',
];

export class FixKyrgyzstanRegions1793141000000 implements MigrationInterface {
  name = 'FixKyrgyzstanRegions1793141000000';

  async up(q: QueryRunner): Promise<void> {
    for (const name of REGIONS) {
      await q.query(
        `INSERT INTO subdivision_region(name) VALUES ($1)
         ON CONFLICT (name) DO NOTHING`,
        [name],
      );
    }

    await q.query(`UPDATE config_option c
      SET "regionId" = fixed.id
      FROM subdivision_region current_region
      JOIN subdivision_region fixed ON fixed.name = CASE
        WHEN lower(current_region.name) LIKE 'баткен%' THEN 'Баткенская область'
        WHEN lower(current_region.name) LIKE 'джалал%' OR lower(current_region.name) LIKE 'жалал%' THEN 'Джалал-Абадская область'
        WHEN lower(current_region.name) LIKE 'иссык%' OR lower(current_region.name) LIKE 'ысык%' THEN 'Иссык-Кульская область'
        WHEN lower(current_region.name) LIKE 'нарын%' THEN 'Нарынская область'
        WHEN lower(current_region.name) LIKE 'ош%' THEN 'Ошская область'
        WHEN lower(current_region.name) LIKE 'талас%' THEN 'Таласская область'
        WHEN lower(current_region.name) LIKE 'чуй%' OR lower(current_region.name) LIKE 'чүй%' THEN 'Чуйская область'
        ELSE NULL
      END
      WHERE c."regionId" = current_region.id`);

    await q.query(
      `UPDATE config_option
      SET "regionId" = NULL
      WHERE "regionId" IN (
        SELECT id FROM subdivision_region WHERE name <> ALL($1)
      )`,
      [REGIONS],
    );
    await q.query(`DELETE FROM subdivision_region WHERE name <> ALL($1)`, [
      REGIONS,
    ]);
  }

  async down(): Promise<void> {}
}
