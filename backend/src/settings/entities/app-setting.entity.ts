import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Generic key/value store for runtime-editable configuration (e.g. Instagram
// session cookies) that must survive restarts and be changed without redeploy.
@Entity('app_setting')
export class AppSetting {
  @PrimaryColumn()
  key: string;

  @Column('text')
  value: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
