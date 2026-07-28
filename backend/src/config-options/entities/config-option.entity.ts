import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

// The controlled-vocabulary fields backed by editable option lists:
// 'subdivision' → «Подразделение» (stored on account.pssiName),
// 'position'    → «Должность»     (stored on account.position).
export const CONFIG_CATEGORIES = ['subdivision', 'position'] as const;
export type ConfigCategory = (typeof CONFIG_CATEGORIES)[number];

// One pickable option for a registration/edit-form dropdown. Options are a
// picklist, not a foreign key: editing or deleting one changes only what future
// forms offer — accounts that already stored a value keep it untouched.
@Entity('config_option')
@Unique('UQ_config_option_category_value', ['category', 'value'])
export class ConfigOption {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  category: ConfigCategory;

  @Column({ type: 'varchar' })
  value: string;

  @CreateDateColumn()
  createdAt: Date;
}
