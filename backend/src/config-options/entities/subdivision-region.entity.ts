import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export const KYRGYZSTAN_REGIONS = [
  'Баткенская область',
  'Джалал-Абадская область',
  'Иссык-Кульская область',
  'Нарынская область',
  'Ошская область',
  'Таласская область',
  'Чуйская область',
] as const;

@Entity('subdivision_region')
@Unique('UQ_subdivision_region_name', ['name'])
export class SubdivisionRegion {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  name: string;

  /** Название по-русски для показа; `null` — показывается исходное значение. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  labelRu: string | null;

  /** Название по-кыргызски для показа; `null` — показывается исходное значение. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  labelKy: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
