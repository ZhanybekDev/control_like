import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { SubdivisionRegion } from './subdivision-region.entity';

// The controlled-vocabulary fields backed by editable option lists, edited on
// the Configuration page:
// 'subdivision' → «Подразделение»  (account.pssiName, employment_contract.district),
// 'position'    → «Должность»      (account.position, employment_contract.position).
export const CONFIG_CATEGORIES = ['subdivision', 'position'] as const;
export type ConfigCategory = (typeof CONFIG_CATEGORIES)[number];

// Hierarchy extends the same picklist records; IDs and stored values stay intact.
@Entity('config_option')
@Unique('UQ_config_option_category_value', ['category', 'value'])
export class ConfigOption {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  category: ConfigCategory;

  @Column({ type: 'varchar' })
  value: string;

  /** Название по-русски для показа; `null` — показывается исходное значение. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  labelRu: string | null;

  /** Название по-кыргызски для показа; `null` — показывается исходное значение. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  labelKy: string | null;

  @Column({ type: 'varchar', nullable: true })
  postalIndex: string | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column({ type: 'varchar', nullable: true })
  address: string | null;

  @Index('IDX_config_option_region')
  @Column({ type: 'int', nullable: true })
  regionId: number | null;

  @ManyToOne(() => SubdivisionRegion, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'regionId',
    foreignKeyConstraintName: 'FK_config_option_region',
  })
  region: SubdivisionRegion | null;

  @CreateDateColumn()
  createdAt: Date;
}
