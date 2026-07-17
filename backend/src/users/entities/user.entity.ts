import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// `admin`: full access. `user`: a regular account. New users default to `user`
// (least privilege); the seeded admin is promoted to `admin` in the migration.
// Access rules are not enforced yet — the field is carried through login/session
// so the frontend and future guards can read it.
export type UserRole = 'admin' | 'user';

@Entity()
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  // Login name, stored normalized (trimmed, lowercased). Must be unique.
  @Column({ unique: true })
  username: string;

  // bcrypt hash — never the raw password. Excluded from default selects.
  @Column({ select: false })
  passwordHash: string;

  @Column({ type: 'varchar', default: 'user' })
  role: UserRole;

  // Auto-provisioned logins start with the shared default password (123456) and
  // must set their own on first login. Cleared once they change it.
  @Column({ default: false })
  mustChangePassword: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
