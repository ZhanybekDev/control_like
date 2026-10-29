import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export const KYRGYZSTAN_REGIONS = [
  'Бишкек',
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

  @CreateDateColumn()
  createdAt: Date;
}
