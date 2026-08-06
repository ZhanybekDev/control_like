import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

// The controlled-vocabulary fields backed by editable option lists:
// 'subdivision' → «Подразделение»  (account.pssiName),
// 'position'    → «Должность»      (account.position) and «Вакантная должность»
//                                  on the candidate questionnaire — one list,
//                                  edited on the Configuration page,
// 'city'        → «Город / регион» (cv_application.city).
//
// 'city' is seeded empty on purpose: it is filled from the «Анкеты» page before
// the public form link is shared.
export const CONFIG_CATEGORIES = ['subdivision', 'position', 'city'] as const;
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
