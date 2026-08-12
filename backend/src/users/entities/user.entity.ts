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

  // Set when the person's account was deleted. The row itself stays: tasks,
  // comments and proposals reference it with ON DELETE CASCADE, so deleting the
  // login would silently destroy work — including tasks this person handed to
  // OTHERS. A disabled login authenticates nothing: JwtStrategy rejects it (so a
  // live session dies on the next request) and login refuses it.
  @Column({ type: 'timestamp', nullable: true })
  disabledAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
