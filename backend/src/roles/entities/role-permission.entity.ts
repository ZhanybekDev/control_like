import {
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Column,
  Unique,
} from 'typeorm';
import { Role } from './role.entity';

// Одна выданная роли галочка. Строка, а не колонка на роль: каталог прав растёт
// вместе с приложением, и каждое новое право не должно требовать миграции
// схемы. Значение сверяется с каталогом из auth/permissions.ts на записи —
// в базе может оказаться только существующее право.
@Entity('role_permission')
@Unique('UQ_role_permission', ['roleId', 'permission'])
export class RolePermission {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('IDX_role_permission_role')
  @Column()
  roleId: number;

  @ManyToOne(() => Role, (role) => role.permissions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roleId' })
  role: Role;

  @Column({ type: 'varchar' })
  permission: string;
}
